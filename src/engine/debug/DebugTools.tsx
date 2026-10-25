import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { activeBackend } from '@engine/render/renderer';
import { useRenderer } from '@engine/render/useRenderer';
import { useEffect, useState } from 'react';
import { exposeDebug, exposeDebugState, isDebugHookEnabled } from './ds';
import { createFrameStats } from './frame-stats';
import { createDebugOverlay, formatOverlay } from './overlay';

/** The overlay text refreshes at this rate: readable, and cheap enough to leave on. */
const OVERLAY_HZ = 4;
/** Exponential smoothing of `__DS__.gpuMs()` (≈ the last 20 frames). */
const GPU_SMOOTHING = 0.05;

const debugLog = log.logger('debug');

type DebugToolsProps = {
  /** `?debug`: profiling, stats-gl graphs and the text overlay. */
  readonly overlay: boolean;
};

/**
 * Debug tooling inside the Canvas (ARCHITECTURE §19). With the debug hook on (dev, test,
 * `?debug`) it feeds `__DS__.perf()`, `renderer()` and `state().sim`; with `overlay` it also turns on
 * scheduler profiling and lazy-loads stats-gl.
 */
export function DebugTools({ overlay }: DebugToolsProps): null {
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const [stats] = useState(createFrameStats);

  useEffect(() => {
    if (!isDebugHookEnabled()) return;
    let last = performance.now();
    // Render phase, after the post pipeline: renderer.info then holds exactly this frame's counts.
    const unregister = scheduler.register({
      id: 'debug.frameStats',
      phase: 'render',
      order: 1000,
      enabled: true,
      update: () => {
        const now = performance.now();
        stats.record(now - last);
        last = now;
        stats.setRenderInfo(renderer.info.render.drawCalls, renderer.info.render.triangles);
      },
    });
    const removers = [
      exposeDebug('perf', () => stats.snapshot()),
      // Starts a fresh window, e.g. after load-time shader compiles.
      exposeDebug('perfReset', () => stats.reset()),
      exposeDebug('renderer', () => ({
        backend: activeBackend(renderer),
        pixelRatio: renderer.getPixelRatio(),
        width: renderer.domElement.width,
        height: renderer.domElement.height,
      })),
      exposeDebugState('sim', () => ({
        frame: scheduler.ctx.frame,
        elapsedS: scheduler.ctx.elapsedS,
        droppedS: scheduler.droppedS,
        paused: scheduler.paused,
      })),
    ];
    return () => {
      for (const remove of removers) remove();
      unregister();
    };
  }, [scheduler, renderer, stats]);

  useEffect(() => {
    if (!overlay) return;
    scheduler.profile = true;
    const view = createDebugOverlay();
    const unregisterText = scheduler.register({
      id: 'debug.overlay',
      phase: 'lateUpdate',
      tickHz: OVERLAY_HZ,
      enabled: true,
      update: () => view.setText(formatOverlay(scheduler, stats.snapshot())),
    });
    let unregisterStats = (): void => {};
    let disposed = false;
    // stats-gl only loads with ?debug, so it stays out of the main bundle.
    import('stats-gl').then(
      ({ default: Stats }) => {
        if (disposed) return;
        const graphs = new Stats({ trackGPU: true, horizontal: true });
        void graphs.init(renderer);
        view.mountStats(graphs.dom);
        // Smoothed GPU ms per frame (for perf scripts): `__DS__.gpuMs()`.
        let gpuMs = 0;
        const unexposeGpu = exposeDebug('gpuMs', () => gpuMs);
        const unregisterGraphs = scheduler.register({
          id: 'debug.statsGl',
          phase: 'render',
          order: 1001,
          enabled: true,
          update: () => {
            // three fills info.render.timestamp (stats-gl's GPU graph) only when asked to resolve.
            void renderer.resolveTimestampsAsync('render');
            graphs.update();
            const last = renderer.info.render.timestamp;
            if (last > 0) gpuMs += (last - gpuMs) * GPU_SMOOTHING;
          },
        });
        unregisterStats = () => {
          unregisterGraphs();
          unexposeGpu();
        };
      },
      (error: unknown) => debugLog.warn('stats-gl failed to load', error),
    );
    return () => {
      disposed = true;
      unregisterStats();
      unregisterText();
      view.dispose();
      scheduler.profile = false;
    };
  }, [overlay, scheduler, renderer, stats]);

  return null;
}
