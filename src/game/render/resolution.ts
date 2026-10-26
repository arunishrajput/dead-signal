import { RESOLUTION_TUNING } from '@content/tuning/resolution';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { benchmarkTier } from '@engine/render/benchmark';
import { createDrsController } from '@engine/render/drs';
import type { QualityStore, QualityTier } from '@engine/render/quality';

const renderLog = log.logger('render');

/**
 * The first-run benchmark (P8.4): `durationS` of rendered frames at the tier the hardware guess
 * chose, measured once the scene is warm (`start`), then `onResult` with the tier to keep (the
 * same or lower). The game persists it, so it runs once a browser profile.
 */
export function registerBenchmark(
  scheduler: Scheduler,
  quality: QualityStore,
  onResult: (tier: QualityTier) => void,
): () => void {
  const t = RESOLUTION_TUNING.benchmark;
  const tested = quality.getState().settings.tier;
  const frames: number[] = [];
  let elapsedS = 0;
  let last = 0;
  const unregister = scheduler.register({
    id: 'render.benchmark',
    phase: 'render',
    order: 1050,
    enabled: true,
    update: () => {
      const now = performance.now();
      if (last > 0) {
        const ms = now - last;
        frames.push(ms);
        elapsedS += ms / 1000;
      }
      last = now;
      if (elapsedS < t.durationS) return;
      unregister();
      const tier = benchmarkTier(tested, frames, t);
      renderLog.info(`benchmark: ${frames.length} frames at ${tested} → ${tier}`);
      onResult(tier);
    },
  });
  return unregister;
}

export type Resolution = {
  /** The render-scale multiplier now in use (1 = the tier's own). */
  readonly scale: number;
};

/**
 * Dynamic resolution (P8.4): every rendered frame's time goes to the controller while `active()`
 * (in play, the setting on, the tier not pinned by `?quality`); a new scale goes to `onScale`,
 * which applies it through the Canvas pixel ratio. A tier change starts it afresh at full scale.
 * Debug: `__DS__.drs.{state(), enable(on), set(scale)}`, `__DS__.state().drs`.
 */
export function registerDynamicResolution(
  scheduler: Scheduler,
  quality: QualityStore,
  options: {
    readonly active: () => boolean;
    readonly onScale: (scale: number) => void;
  },
): () => void {
  const drs = createDrsController(RESOLUTION_TUNING.drs);
  let forced: boolean | null = null;
  let last = 0;
  let applied = drs.state.scale;
  const apply = (scale: number): void => {
    if (scale === applied) return;
    applied = scale;
    options.onScale(scale);
  };
  const removers = [
    scheduler.register({
      id: 'render.drs',
      phase: 'render',
      order: 1060,
      enabled: true,
      update: () => {
        const now = performance.now();
        const ms = last > 0 ? now - last : 0;
        last = now;
        const on = forced ?? options.active();
        if (!on) {
          apply(drs.state.scale);
          return;
        }
        if (ms > 0) apply(drs.update(ms));
      },
    }),
    quality.subscribe(() => {
      drs.reset();
      apply(drs.state.scale);
    }),
    exposeDebug('drs', {
      state: () => ({ ...drs.state, active: forced ?? options.active() }),
      enable: (on: boolean | null) => {
        forced = on;
      },
      set: (scale: number) => {
        drs.reset(scale);
        apply(drs.state.scale);
      },
    }),
    exposeDebugState('drs', () => ({
      scale: drs.state.scale,
      probing: drs.state.probing,
      active: forced ?? options.active(),
    })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
