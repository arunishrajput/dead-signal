import { useScheduler } from '@engine/core/scheduler-react';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { useRenderer } from './useRenderer';

/**
 * Frames rendered after compiling before the scene counts as warm: the post pipeline's own quad
 * material compiles on its first render, and the next frames confirm nothing else stalls.
 */
const WARMUP_FRAMES = 3;

type WarmupProps = {
  /** Begin once the scene's content exists (ARCHITECTURE §5.1: pre-compile behind loading). */
  readonly start: boolean;
  readonly onCompiled: () => void;
  readonly onWarm: () => void;
  readonly onError: (error: unknown) => void;
  /**
   * Compiles the scene as it will be drawn (the post pipeline's scene pass, with its target and
   * MRT); when it's absent or returns null, the scene is compiled for the canvas. Must be stable.
   */
  readonly compile?: () => Promise<void> | null;
};

/** Pre-compiles every material in the scene, then waits a few rendered frames. */
export function Warmup({ start, onCompiled, onWarm, onError, compile }: WarmupProps): null {
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const scene = useThree((s) => s.scene);
  // The camera at mount: swapping the default camera later mustn't re-run the warm-up.
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    let unregister = (): void => {};
    (compile?.() ?? renderer.compileAsync(scene, camera)).then(
      () => {
        if (cancelled) return;
        onCompiled();
        let frames = 0;
        // Render phase still runs while the game is paused for loading, so frames do get drawn.
        unregister = scheduler.register({
          id: 'render.warmup',
          phase: 'render',
          order: 1100,
          enabled: true,
          update: () => {
            frames += 1;
            if (frames < WARMUP_FRAMES) return;
            unregister();
            onWarm();
          },
        });
      },
      (error: unknown) => {
        if (!cancelled) onError(error);
      },
    );
    return () => {
      cancelled = true;
      unregister();
    };
  }, [start, renderer, scene, camera, scheduler, onCompiled, onWarm, onError, compile]);
  return null;
}
