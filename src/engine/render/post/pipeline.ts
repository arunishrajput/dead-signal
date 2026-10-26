import { pass, renderOutput, toneMapping, uniform } from 'three/tsl';
import type {
  Camera,
  Node,
  NodeFrame,
  Object3D,
  PassNode,
  Renderer,
  UniformNode,
} from 'three/webgpu';
import { AgXToneMapping, NoToneMapping, RenderPipeline, SRGBColorSpace } from 'three/webgpu';
import type { Backend } from '../backend';
import type { QualitySettings, QualityTier } from '../quality';
import { renderCounts } from '../render-counts';

/**
 * Where an effect sits relative to tone mapping (ARCHITECTURE §9.2):
 * - `hdr`: linear, scene-referred colour before AgX (AO, fog composite, bloom).
 * - `ldr`: display-referred sRGB after AgX (grading LUT, distortion, grain, vignette, FXAA/SMAA,
 *   which expect sRGB input).
 */
export type PostStage = 'hdr' | 'ldr';

export type PostContext = {
  readonly backend: Backend;
  readonly quality: QualitySettings;
  /** The scene pass (its depth, for effects that rebuild positions) and the camera it draws. */
  readonly scene?: PassNode;
  readonly camera?: Camera;
  /** The AgX exposure (a linear multiplier), for effects that judge brightness as displayed. */
  readonly exposure?: UniformNode<'float', number>;
};

/** One post effect. `build` runs only when the pipeline rebuilds, never per frame. */
export type PostEffect = {
  readonly id: string;
  readonly stage: PostStage;
  /** Ascending within its stage. */
  readonly order: number;
  /** Tiers that run it (PRD §6.1 post row). */
  readonly tiers: readonly QualityTier[];
  /** Debug toggle; change it through {@link PostPipeline.setEnabled} so the graph rebuilds. */
  enabled: boolean;
  /** Wraps `input` (a vec4 colour node) and returns the new colour node. Drive it with uniforms. */
  build(input: Node<'vec4'>, ctx: PostContext): Node<'vec4'>;
  /** Called every frame before the pipeline draws, while the effect is active (CPU-side packing). */
  beforeRender?(): void;
  /**
   * Frees what the last `build` made (render targets, temp nodes). The pipeline calls it before
   * every rebuild and on dispose, so it must tolerate being called with nothing built.
   */
  dispose?(): void;
};

export type PostPipelineOptions = {
  readonly effects: readonly PostEffect[];
  readonly quality: QualitySettings;
  readonly backend: Backend;
  /** Initial AgX exposure (linear multiplier). */
  readonly exposure: number;
};

export type PostPipeline = {
  /** Renders the scene pass and the effect chain to the canvas. Call once per frame. */
  render(): void;
  setQuality(quality: QualitySettings): void;
  setEnabled(effectId: string, enabled: boolean): void;
  /** Ids of the effects in the current graph, in order. */
  activeEffects(): string[];
  setExposure(exposure: number): void;
  dispose(): void;
};

const byOrder = (a: PostEffect, b: PostEffect): number => a.order - b.order;

/**
 * three's TSL post pipeline (`RenderPipeline` + `pass()`), verified on WebGPU and WebGL2 in P1.7:
 * scene pass → hdr effects → AgX (our exposure uniform) → sRGB → ldr effects → canvas.
 */
export function createPostPipeline(
  renderer: Renderer,
  scene: Object3D,
  camera: Camera,
  options: PostPipelineOptions,
): PostPipeline {
  const pipeline = new RenderPipeline(renderer);
  // We place tone mapping and the sRGB conversion ourselves, between the two stages.
  pipeline.outputColorTransform = false;
  // No MSAA on the scene target: anti-aliasing is a per-tier post effect (PRD §6.1).
  const scenePass = pass(scene, camera, { samples: 0 });
  // Count the scene pass's own draws (shadow maps render inside it): the rest are post quads.
  const info = renderer.info.render;
  const drawScene = scenePass.updateBefore.bind(scenePass);
  scenePass.updateBefore = (frame: NodeFrame) => {
    const calls = info.drawCalls;
    const triangles = info.triangles;
    const result = drawScene(frame);
    renderCounts.sceneDrawCalls = info.drawCalls - calls;
    renderCounts.sceneTriangles = info.triangles - triangles;
    renderCounts.counted = true;
    return result;
  };
  const exposure = uniform(options.exposure);
  const effects = [...options.effects];
  let quality = options.quality;
  let active: PostEffect[] = [];

  const rebuild = (): void => {
    for (const e of active) e.dispose?.();
    const ctx: PostContext = {
      backend: options.backend,
      quality,
      scene: scenePass,
      camera,
      exposure,
    };
    active = effects.filter((e) => e.enabled && e.tiers.includes(quality.tier));
    let color: Node<'vec4'> = scenePass;
    for (const e of active.filter((x) => x.stage === 'hdr').sort(byOrder)) {
      color = e.build(color, ctx);
    }
    color = renderOutput(
      toneMapping(AgXToneMapping, exposure, color),
      NoToneMapping,
      SRGBColorSpace,
    );
    for (const e of active.filter((x) => x.stage === 'ldr').sort(byOrder)) {
      color = e.build(color, ctx);
    }
    pipeline.outputNode = color;
    pipeline.needsUpdate = true;
  };
  rebuild();

  return {
    render: () => {
      for (const e of active) e.beforeRender?.();
      pipeline.render();
    },
    setQuality: (next) => {
      if (next === quality) return;
      quality = next;
      rebuild();
    },
    setEnabled: (effectId, enabled) => {
      const effect = effects.find((e) => e.id === effectId);
      if (!effect || effect.enabled === enabled) return;
      effect.enabled = enabled;
      rebuild();
    },
    activeEffects: () => [
      ...active
        .filter((e) => e.stage === 'hdr')
        .sort(byOrder)
        .map((e) => e.id),
      ...active
        .filter((e) => e.stage === 'ldr')
        .sort(byOrder)
        .map((e) => e.id),
    ],
    setExposure: (value) => {
      exposure.value = value;
    },
    dispose: () => {
      pipeline.dispose();
      scenePass.dispose();
      for (const e of effects) e.dispose?.();
    },
  };
}
