import type { Phase, Scheduler } from '@engine/core/scheduler';
import { PHASES } from '@engine/core/scheduler';

/** One frame over the hitch threshold, with what was going on (P8.5). */
export type Hitch = {
  /** Seconds since the page loaded. */
  readonly atS: number;
  readonly frameMs: number;
  /**
   * Each phase's ms that frame, but render: the log records during it, so render's own time is in
   * `top` (render.post: the scene and post submission, including shaders compiled on the spot).
   */
  readonly phases: Readonly<Partial<Record<Phase, number>>>;
  /** The systems that ran slowest that frame: [id, ms]. */
  readonly top: readonly (readonly [string, number])[];
  /** Shader programs created that frame (a first use compiling on the spot). */
  readonly newPrograms: number;
  readonly drawCalls: number;
  readonly postDrawCalls: number;
  /** Extra context lines (the overlay's: streaming, the player). */
  readonly context: readonly string[];
};

export type HitchLog = {
  /** Records a frame; returns the hitch when it was one, else null. Allocates only for hitches. */
  record(
    frameMs: number,
    info: {
      readonly programs: number;
      readonly drawCalls: number;
      readonly postDrawCalls: number;
    },
    context: () => readonly string[],
  ): Hitch | null;
  /** The most recent hitches, oldest first. */
  list(): readonly Hitch[];
};

/**
 * Keeps the last `capacity` frames over `thresholdMs` with their context (the `?debug` hitch
 * detector, P8.5). Needs the scheduler profiling (the overlay turns it on) for the systems' ms.
 */
export function createHitchLog(scheduler: Scheduler, thresholdMs: number, capacity = 50): HitchLog {
  const hitches: Hitch[] = [];
  let programs = -1;
  return {
    record(frameMs, info, context) {
      const newPrograms = programs < 0 ? 0 : Math.max(0, info.programs - programs);
      programs = info.programs;
      if (frameMs <= thresholdMs) return null;
      const frame = scheduler.ctx.frame;
      const phases: Partial<Record<Phase, number>> = {};
      for (let i = 0; i < PHASES.length; i++) {
        const phase = PHASES[i];
        const ms = scheduler.phaseLastMs[i] ?? 0;
        if (phase && phase !== 'render' && ms >= 0.5) phases[phase] = Math.round(ms * 10) / 10;
      }
      const top = scheduler
        .systems()
        .filter((s) => s.lastFrame === frame && s.lastMs >= 0.5)
        .sort((a, b) => b.lastMs - a.lastMs)
        .slice(0, 5)
        .map((s) => [s.id, Math.round(s.lastMs * 10) / 10] as const);
      const hitch: Hitch = {
        atS: Math.round(performance.now()) / 1000,
        frameMs: Math.round(frameMs * 10) / 10,
        phases,
        top,
        newPrograms,
        drawCalls: info.drawCalls,
        postDrawCalls: info.postDrawCalls,
        context: context(),
      };
      hitches.push(hitch);
      if (hitches.length > capacity) hitches.shift();
      return hitch;
    },
    list: () => hitches,
  };
}

/** One line for the log. */
export function formatHitch(h: Hitch): string {
  const phases = Object.entries(h.phases)
    .map(([p, ms]) => `${p} ${ms}`)
    .join(', ');
  const top = h.top.map(([id, ms]) => `${id} ${ms}`).join(', ');
  return `hitch ${h.frameMs} ms at ${h.atS} s: phases [${phases}] top [${top}] programs +${h.newPrograms} calls ${h.drawCalls}+${h.postDrawCalls}${h.context.length ? ` | ${h.context.join(' | ')}` : ''}`;
}
