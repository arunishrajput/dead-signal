import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug } from '@engine/debug/ds';
import type { DebugFolder } from '@engine/debug/panel';
import { registerDebugFolder } from '@engine/debug/panel';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { PostEffect, PostPipeline } from './post/pipeline';
import { createPostPipeline } from './post/pipeline';
import type { QualityStore } from './quality';
import { activeBackend } from './renderer';
import { useRenderer } from './useRenderer';

type PostRendererProps = {
  /** Must be stable (memoized): a new array rebuilds the whole pipeline. */
  readonly effects: readonly PostEffect[];
  readonly quality: QualityStore;
  readonly exposure: number;
  /**
   * A multiplier on `exposure` read every frame (the game's fixed exposure per time band, P6.5);
   * the debug panel's exposure stays the base it multiplies.
   */
  readonly exposureScale?: { readonly value: number };
  /**
   * Don't draw yet. While loading, anything drawn compiles its pipelines on the spot, blocking a
   * frame for seconds on a cold shader cache; held until `Warmup` has compiled the scene
   * asynchronously, nothing compiles that way.
   */
  readonly hold?: boolean;
  /**
   * Effects switched on or off by the player's settings (e.g. motion blur), applied over each
   * effect's default whenever they change. The debug toggles still override until the next change.
   */
  readonly toggles?: Readonly<Record<string, boolean>>;
  /**
   * Receives the pipeline's `compile` (or null on unmount), for `Warmup` to compile the scene as
   * the scene pass draws it (P8.3).
   */
  readonly onCompiler?: (compile: (() => Promise<void>) | null) => void;
};

/**
 * Owns the post pipeline and registers the `render` phase system that draws every frame through
 * it (ARCHITECTURE §6, §9.2). Rebuilds the effect graph when the quality tier changes.
 */
export function PostRenderer({
  effects,
  quality,
  exposure,
  exposureScale,
  hold = false,
  toggles,
  onCompiler,
}: PostRendererProps): null {
  const holding = useRef(hold);
  holding.current = hold;
  const latestToggles = useRef(toggles);
  latestToggles.current = toggles;
  const pipeline = useRef<PostPipeline | null>(null);
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const post = createPostPipeline(renderer, scene, camera, {
      effects,
      quality: quality.getState().settings,
      backend: activeBackend(renderer),
      exposure,
    });
    for (const [id, on] of Object.entries(latestToggles.current ?? {})) post.setEnabled(id, on);
    pipeline.current = post;
    onCompiler?.(() => post.compile());
    const system = {
      id: 'render.post',
      phase: 'render' as const,
      enabled: true,
      update: () => {
        if (exposureScale) post.setExposure(currentExposure * exposureScale.value);
        if (!holding.current) post.render();
      },
    };
    const unregister = scheduler.register(system);
    const unsubscribe = quality.subscribe((s) => post.setQuality(s.settings));
    let currentExposure = exposure;
    const setExposure = (value: number): void => {
      currentExposure = value;
      post.setExposure(value);
    };
    const unexpose = exposeDebug('post', {
      effects: () => effects.map((e) => ({ id: e.id, enabled: e.enabled, tiers: e.tiers })),
      active: () => post.activeEffects(),
      toggle: (id: string, on: boolean) => post.setEnabled(id, on),
      setExposure,
      // Tests on a GPU-less runner: stop drawing (the canvas keeps its last frame) so the
      // simulation runs at the display rate instead of the software renderer's few FPS.
      draw: (on: boolean) => {
        system.enabled = on;
      },
    });
    const controls: Record<string, DebugFolder[string]> = {
      exposure: {
        kind: 'number',
        min: 0.1,
        max: 4,
        step: 0.05,
        get: () => currentExposure,
        set: setExposure,
      },
    };
    for (const e of effects) {
      controls[e.id] = {
        kind: 'toggle',
        get: () => e.enabled,
        set: (on) => post.setEnabled(e.id, on),
      };
    }
    const unregisterFolder = registerDebugFolder('Post', controls);
    return () => {
      unregisterFolder();
      unexpose();
      unsubscribe();
      unregister();
      pipeline.current = null;
      onCompiler?.(null);
      post.dispose();
    };
  }, [scheduler, renderer, scene, camera, effects, quality, exposure, exposureScale, onCompiler]);
  useEffect(() => {
    for (const [id, on] of Object.entries(toggles ?? {})) pipeline.current?.setEnabled(id, on);
  }, [toggles]);
  return null;
}
