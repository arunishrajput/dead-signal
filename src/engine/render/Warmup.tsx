import { useScheduler } from '@engine/core/scheduler-react';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { compileInParallel, parallelPipelines } from './parallel-pipelines';
import { useRenderer } from './useRenderer';

/**
 * After compiling, the scene counts as warm once this many frames in a row were smooth: under
 * `SMOOTH_FRAME_MS`, or under twice the fastest frame since compiling (a software renderer is
 * never under 50 ms, but it is steady). The first frames still compile what `compileAsync`
 * doesn't (the post quads, every shadow pass's depth variants: P8.5 measured 174 programs and
 * 0.8 s on WebGPU Ultra), and the GPU can stay busy with them a frame or two later. Those frames
 * compile in parallel (P18.3, `parallelPipelines`). Click to begin waits for all of it, so it
 * doesn't spill into play.
 */
const SMOOTH_FRAMES = 6;
const SMOOTH_FRAME_MS = 50;
/** But never longer than this after compiling, s (a slow machine still gets to play). */
const MAX_SETTLE_S = 20;
/** Nor longer than this for pipelines still compiling in parallel, s (P18.3). */
const MAX_PENDING_S = 90;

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
    let parallel = { pending: () => 0, restore: () => {} };
    compileInParallel(renderer, () => compile?.() ?? renderer.compileAsync(scene, camera)).then(
      () => {
        if (cancelled) return;
        onCompiled();
        parallel = parallelPipelines(renderer);
        let smooth = 0;
        let last = 0;
        let fastest = Number.POSITIVE_INFINITY;
        let since = performance.now();
        let compiling = true;
        const began = since;
        // Render phase still runs while the game is paused for loading, so frames do get drawn.
        unregister = scheduler.register({
          id: 'render.warmup',
          phase: 'render',
          order: 1100,
          enabled: true,
          update: () => {
            const now = performance.now();
            // First every pipeline the frames met compiles (in parallel), then the frames settle.
            if (compiling) {
              if (parallel.pending() > 0 && now - began < MAX_PENDING_S * 1000) return;
              performance.mark('load:pipelines');
              compiling = false;
              since = now;
              last = 0;
              return;
            }
            if (last > 0) {
              const ms = now - last;
              fastest = Math.min(fastest, ms);
              smooth = ms < Math.max(SMOOTH_FRAME_MS, fastest * 2) ? smooth + 1 : 0;
            }
            last = now;
            // A pipeline met since (a shadow pass drawn once its casters were) restarts the count.
            if (parallel.pending() > 0) smooth = 0;
            if (smooth < SMOOTH_FRAMES && now - since < MAX_SETTLE_S * 1000) return;
            unregister();
            parallel.restore();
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
      parallel.restore();
    };
  }, [start, renderer, scene, camera, scheduler, onCompiled, onWarm, onError, compile]);
  return null;
}
