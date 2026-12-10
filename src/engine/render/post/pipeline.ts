import { mrt, output, pass, renderOutput, toneMapping, uniform } from 'three/tsl';
import type {
  Camera,
  Node,
  NodeFrame,
  Object3D,
  PassNode,
  Renderer,
  UniformNode,
} from 'three/webgpu';
import {
  AgXToneMapping,
  NoToneMapping,
  RenderPipeline,
  SRGBColorSpace,
  Vector2,
} from 'three/webgpu';
import type { Backend } from '../backend';
import type { QualitySettings, QualityTier } from '../quality';
import { renderCounts } from '../render-counts';
import { pinSceneContext } from './scene-context';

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
  /** Narrows `tiers` by backend or setting (P8.7: TRAA on WebGPU only). Default: always. */
  readonly runsOn?: (quality: QualitySettings, backend: Backend) => boolean;
  /** Debug toggle; change it through {@link PostPipeline.setEnabled} so the graph rebuilds. */
  enabled: boolean;
  /**
   * Extra outputs the effect needs from the scene pass (MRT), e.g. `{ velocity }` (P8.3). Read
   * before any `build`, so builds can take them with `ctx.scene.getTextureNode(name)`. Every lit
   * material recompiles when the set changes (a tier switch already does).
   */
  sceneOutputs?(quality: QualitySettings): Readonly<Record<string, Node>> | null;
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
  /**
   * Compiles the scene the way its pass draws it: into the pass's target (its colour format) with
   * its MRT, so a warm-up builds the shaders the frames will use (P8.3: three keys a material's
   * build without the MRT, so one compiled outside the pass would be reused without the velocity
   * output).
   */
  compile(): Promise<void>;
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
  // Count the scene pass's own draws (shadow maps render inside it): the rest are post quads.
  const info = renderer.info.render;
  const createScenePass = (): PassNode => {
    // No MSAA on the scene target: anti-aliasing is a per-tier post effect (PRD §6.1).
    const node = pass(scene, camera, { samples: 0 });
    const drawScene = node.updateBefore.bind(node);
    node.updateBefore = (frame: NodeFrame) => {
      const calls = info.drawCalls;
      const triangles = info.triangles;
      const result = drawScene(frame);
      renderCounts.sceneDrawCalls = info.drawCalls - calls;
      renderCounts.sceneTriangles = info.triangles - triangles;
      renderCounts.counted = true;
      return result;
    };
    return node;
  };
  let scenePass = createScenePass();
  const unpinSceneContext = pinSceneContext(renderer, () => scenePass.renderTarget);
  const exposure = uniform(options.exposure);
  const effects = [...options.effects];
  let quality = options.quality;
  let active: PostEffect[] = [];
  let outputsKey = '';

  const rebuild = (): void => {
    for (const e of active) e.dispose?.();
    active = effects.filter(
      (e) =>
        e.enabled &&
        e.tiers.includes(quality.tier) &&
        (e.runsOn?.(quality, options.backend) ?? true),
    );
    let outputs: Record<string, Node> | null = null;
    for (const e of active) {
      const extra = e.sceneOutputs?.(quality);
      if (extra) outputs = { ...(outputs ?? {}), ...extra };
    }
    const key = Object.keys(outputs ?? {})
      .sort()
      .join();
    if (key !== outputsKey) {
      // A pass keeps the attachments it was given, so a different set needs a new pass; and
      // every material rebuilt, because their builds are cached without the MRT: the renderer's
      // context node version is part of every render object's cache key.
      if (outputsKey !== '') {
        scenePass.dispose();
        scenePass = createScenePass();
      }
      if (outputsKey !== '' || key !== '') renderer.contextNode.needsUpdate = true;
      outputsKey = key;
    }
    scenePass.setMRT(outputs ? mrt({ output, ...outputs }) : null);
    const ctx: PostContext = {
      backend: options.backend,
      quality,
      scene: scenePass,
      camera,
      exposure,
    };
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
    compile: async () => {
      // At its drawing size first: a target first sized by the frame after compiling would be
      // reallocated under the compile's commands (WebGPU: a destroyed depth texture in a submit).
      const size = renderer.getDrawingBufferSize(new Vector2());
      scenePass.setSize(size.width, size.height);
      // three's compile skips what the camera can't see; everything loaded should be ready when
      // it first comes into view (P8.7: the slice's figure hitched 80–144 ms when it did). Nothing
      // draws while the scene is held for the warm-up, so lifting the culling costs nothing.
      const culled: Object3D[] = [];
      scene.traverse((object) => {
        if (object.frustumCulled) {
          object.frustumCulled = false;
          culled.push(object);
        }
      });
      try {
        await scenePass.compileAsync(renderer);
      } finally {
        for (const object of culled) object.frustumCulled = true;
      }
    },
    dispose: () => {
      unpinSceneContext();
      pipeline.dispose();
      scenePass.dispose();
      for (const e of effects) e.dispose?.();
    },
  };
}
