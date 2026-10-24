import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug } from '@engine/debug/ds';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Renderer } from 'three/webgpu';
import type { PostEffect } from './post/pipeline';
import { createPostPipeline } from './post/pipeline';
import type { QualityStore } from './quality';
import { activeBackend } from './renderer';

/** R3F's `gl`, narrowed: R3F types it as WebGLRenderer, but ours is a three/webgpu Renderer. */
function useRenderer(): Renderer {
  const gl: unknown = useThree((s) => s.gl);
  if (!(gl instanceof Renderer)) throw new Error('expected a three/webgpu Renderer as R3F gl');
  return gl;
}

type PostRendererProps = {
  /** Must be stable (memoized): a new array rebuilds the whole pipeline. */
  readonly effects: readonly PostEffect[];
  readonly quality: QualityStore;
  readonly exposure: number;
};

/**
 * Owns the post pipeline and registers the `render` phase system that draws every frame through
 * it (ARCHITECTURE §6, §9.2). Rebuilds the effect graph when the quality tier changes.
 */
export function PostRenderer({ effects, quality, exposure }: PostRendererProps): null {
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
    const unregister = scheduler.register({
      id: 'render.post',
      phase: 'render',
      enabled: true,
      update: () => post.render(),
    });
    const unsubscribe = quality.subscribe((s) => post.setQuality(s.settings));
    const unexpose = exposeDebug('post', {
      effects: () => effects.map((e) => ({ id: e.id, enabled: e.enabled, tiers: e.tiers })),
      active: () => post.activeEffects(),
      toggle: (id: string, on: boolean) => post.setEnabled(id, on),
      setExposure: (value: number) => post.setExposure(value),
    });
    return () => {
      unexpose();
      unsubscribe();
      unregister();
      post.dispose();
    };
  }, [scheduler, renderer, scene, camera, effects, quality, exposure]);
  return null;
}
