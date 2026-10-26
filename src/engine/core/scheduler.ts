import { log } from './log';

/**
 * The Scheduler (ARCHITECTURE §6, ADR-0003): every per-frame system runs here, in a fixed phase
 * order, driven by one R3F `useFrame` (see SchedulerDriver). Allocation-free per frame.
 */

export const PHASES = [
  'input',
  'time',
  'preUpdate',
  'fixed',
  'update',
  'streaming',
  'lateUpdate',
  'render',
] as const;
export type Phase = (typeof PHASES)[number];

/**
 * Phases that stop while the game is paused; input, streaming, lateUpdate and render keep running.
 * Streaming advances no simulation: the world keeps loading behind the loading screen and menus.
 */
const SIM_PHASES: ReadonlySet<Phase> = new Set(['time', 'preUpdate', 'fixed', 'update']);

/** Per-frame values shared by every system. One object, mutated in place each frame. */
export type SystemContext = {
  /** Frames run since the scheduler was created. */
  readonly frame: number;
  /** Simulation time in seconds; doesn't advance while paused. */
  readonly elapsedS: number;
  /** This frame's delta, clamped to `maxFrameDtS`. */
  readonly frameDtS: number;
  /** Fixed-step interpolation factor in [0, 1): how far render time is past the last fixed step. */
  readonly alpha: number;
  /** Fixed steps run this frame (0 to `maxSubsteps`). */
  readonly substeps: number;
  readonly paused: boolean;
};

export type System = {
  /** Unique, namespaced: `player.controller`. */
  readonly id: string;
  readonly phase: Phase;
  /** Ascending within the phase (default 0); ties keep registration order. */
  readonly order?: number;
  /** Throttle to this rate (e.g. AI perception at 10). Not allowed in the `fixed` phase. */
  readonly tickHz?: number;
  enabled: boolean;
  /** Runs once on register. The system doesn't update until a returned promise resolves. */
  init?(ctx: SystemContext): void | Promise<void>;
  /** `dt` is the fixed step in `fixed`, the time since the last tick when throttled, else the frame dt. */
  update(ctx: SystemContext, dt: number): void;
  dispose?(): void;
};

export type SchedulerOptions = {
  /** Fixed simulation step (default 1/60 s). */
  readonly fixedStepS?: number;
  /** Fixed steps per frame before the rest is dropped (default 4): avoids the spiral of death. */
  readonly maxSubsteps?: number;
  /** Frame delta clamp (default 0.1 s), e.g. after a tab switch or a long hitch. */
  readonly maxFrameDtS?: number;
  /** A system threw (in init or update). It is disabled before this is called. */
  readonly onSystemError?: (systemId: string, error: unknown) => void;
  /** Time source for profiling (default `performance.now`). */
  readonly now?: () => number;
};

/** A system's state as the debug overlay sees it. */
export type SystemInfo = {
  readonly id: string;
  readonly phase: Phase;
  readonly enabled: boolean;
  readonly ready: boolean;
  /** Smoothed ms per update (0 unless profiling). */
  readonly ms: number;
  /** The last update's ms, unsmoothed, and the frame it ran in (profiling only; P8.5 hitches). */
  readonly lastMs: number;
  readonly lastFrame: number;
};

export type Scheduler = {
  /** Adds a system (runs `init`). Returns a function that removes and disposes it. */
  register(system: System): () => void;
  /** Runs one frame. `dtS` is the real elapsed time since the previous frame, in seconds. */
  frame(dtS: number): void;
  readonly ctx: SystemContext;
  paused: boolean;
  /** Time every phase and system (debug only: two clock reads per system per frame). */
  profile: boolean;
  /** Smoothed ms per phase, indexed like {@link PHASES}. Updated in place; zeros unless profiling. */
  readonly phaseMs: Float64Array;
  /** The latest frame's ms per phase (unsmoothed, for the perf recorder); zeros unless profiling. */
  readonly phaseLastMs: Float64Array;
  /** Simulation time dropped by the substep cap since creation (a stall indicator). */
  readonly droppedS: number;
  systems(): SystemInfo[];
  /** Removes and disposes every system. The scheduler stays usable. */
  clear(): void;
};

// Golden-ratio fraction: successive multiples spread over [0, 1) evenly for any count, so throttled
// systems with the same rate land on different frames without rebalancing older ones.
const GOLDEN_FRACTION = 0.618_033_988_749_895;
/** Exponential smoothing for the profiling numbers (≈ the last 10 frames). */
const PROFILE_SMOOTHING = 0.1;

type Entry = {
  readonly system: System;
  readonly periodS: number;
  accumS: number;
  sinceS: number;
  ready: boolean;
  removed: boolean;
  ms: number;
  lastMs: number;
  lastFrame: number;
};

type MutableContext = { -readonly [K in keyof SystemContext]: SystemContext[K] };

export function createScheduler(options: SchedulerOptions = {}): Scheduler {
  const fixedStepS = options.fixedStepS ?? 1 / 60;
  const maxSubsteps = options.maxSubsteps ?? 4;
  const maxFrameDtS = options.maxFrameDtS ?? 0.1;
  const now = options.now ?? (() => performance.now());
  const onSystemError =
    options.onSystemError ??
    ((id: string, error: unknown) => log.write('error', 'scheduler', `system ${id} failed`, error));

  const ctx: MutableContext = {
    frame: 0,
    elapsedS: 0,
    frameDtS: 0,
    alpha: 0,
    substeps: 0,
    paused: false,
  };
  const buckets: Entry[][] = PHASES.map(() => []);
  const byId = new Map<string, Entry>();
  const staggerCounts = new Map<number, number>();
  const phaseMs = new Float64Array(PHASES.length);
  const phaseLastMs = new Float64Array(PHASES.length);
  const deferred: (() => void)[] = [];
  let fixedAccumS = 0;
  let droppedS = 0;
  let inFrame = false;
  let profile = false;

  const fail = (entry: Entry, error: unknown): void => {
    entry.system.enabled = false;
    onSystemError(entry.system.id, error);
  };

  const insert = (entry: Entry): void => {
    const bucket = buckets[PHASES.indexOf(entry.system.phase)];
    if (!bucket) return;
    // After every entry of equal order, so ties keep registration order.
    const order = entry.system.order ?? 0;
    const at = bucket.findIndex((e) => (e.system.order ?? 0) > order);
    bucket.splice(at === -1 ? bucket.length : at, 0, entry);
  };

  const remove = (entry: Entry): void => {
    const bucket = buckets[PHASES.indexOf(entry.system.phase)];
    const at = bucket?.indexOf(entry) ?? -1;
    if (bucket && at !== -1) bucket.splice(at, 1);
    try {
      entry.system.dispose?.();
    } catch (error) {
      onSystemError(entry.system.id, error);
    }
  };

  const unregister = (entry: Entry): void => {
    if (entry.removed) return;
    entry.removed = true;
    byId.delete(entry.system.id);
    // Never splice a bucket mid-iteration: the removed flag hides it until the frame ends.
    if (inFrame) deferred.push(() => remove(entry));
    else remove(entry);
  };

  const register = (system: System): (() => void) => {
    if (byId.has(system.id)) throw new Error(`[scheduler] duplicate system id: ${system.id}`);
    if (system.tickHz !== undefined && (system.phase === 'fixed' || !(system.tickHz > 0))) {
      throw new Error(`[scheduler] ${system.id}: tickHz must be > 0 and not in the fixed phase`);
    }
    const periodS = system.tickHz ? 1 / system.tickHz : 0;
    let accumS = 0;
    if (system.tickHz) {
      const n = staggerCounts.get(system.tickHz) ?? 0;
      staggerCounts.set(system.tickHz, n + 1);
      // The first system of a rate ticks on its first frame; later ones are offset.
      accumS = periodS * (1 - ((n * GOLDEN_FRACTION) % 1));
    }
    const entry: Entry = {
      system,
      periodS,
      accumS,
      sinceS: 0,
      ready: false,
      removed: false,
      ms: 0,
      lastMs: 0,
      lastFrame: -1,
    };
    byId.set(system.id, entry);
    if (inFrame) {
      deferred.push(() => {
        if (!entry.removed) insert(entry);
      });
    } else {
      insert(entry);
    }

    try {
      const pending = system.init?.(ctx);
      if (pending instanceof Promise) {
        pending.then(
          () => {
            entry.ready = true;
          },
          (error: unknown) => fail(entry, error),
        );
      } else {
        entry.ready = true;
      }
    } catch (error) {
      fail(entry, error);
    }
    return () => unregister(entry);
  };

  const runEntry = (entry: Entry, dt: number): void => {
    const start = profile ? now() : 0;
    try {
      entry.system.update(ctx, dt);
    } catch (error) {
      fail(entry, error);
    }
    if (profile) {
      const ms = now() - start;
      entry.ms += (ms - entry.ms) * PROFILE_SMOOTHING;
      entry.lastMs = ms;
      entry.lastFrame = ctx.frame;
    }
  };

  const runPhase = (index: number, dt: number): void => {
    const bucket = buckets[index];
    if (!bucket) return;
    for (let i = 0; i < bucket.length; i++) {
      const entry = bucket[i];
      if (!entry || entry.removed || !entry.ready || !entry.system.enabled) continue;
      if (entry.periodS === 0) {
        runEntry(entry, dt);
        continue;
      }
      entry.accumS += dt;
      entry.sinceS += dt;
      if (entry.accumS < entry.periodS) continue;
      // At most one tick per frame; whole missed periods are dropped, the phase offset is kept.
      entry.accumS = (entry.accumS - entry.periodS) % entry.periodS;
      const since = entry.sinceS;
      entry.sinceS = 0;
      runEntry(entry, since);
    }
  };

  const timePhase = (index: number, start: number): void => {
    const ms = now() - start;
    const prev = phaseMs[index] ?? 0;
    phaseMs[index] = prev + (ms - prev) * PROFILE_SMOOTHING;
    phaseLastMs[index] = ms;
  };

  const FIXED = PHASES.indexOf('fixed');

  const frame = (dtS: number): void => {
    inFrame = true;
    const dt = Math.min(Math.max(dtS, 0), maxFrameDtS);
    ctx.frame += 1;
    ctx.frameDtS = dt;
    ctx.paused = scheduler.paused;
    ctx.substeps = 0;
    if (!ctx.paused) ctx.elapsedS += dt;

    for (let p = 0; p < PHASES.length; p++) {
      const phase = PHASES[p] as Phase;
      if (ctx.paused && SIM_PHASES.has(phase)) {
        phaseLastMs[p] = 0;
        continue;
      }
      const start = profile ? now() : 0;
      if (p === FIXED) {
        fixedAccumS += dt;
        while (fixedAccumS >= fixedStepS && ctx.substeps < maxSubsteps) {
          runPhase(p, fixedStepS);
          fixedAccumS -= fixedStepS;
          ctx.substeps += 1;
        }
        if (fixedAccumS >= fixedStepS) {
          const kept = fixedAccumS % fixedStepS;
          droppedS += fixedAccumS - kept;
          fixedAccumS = kept;
        }
        ctx.alpha = fixedAccumS / fixedStepS;
      } else {
        runPhase(p, dt);
      }
      if (profile) timePhase(p, start);
    }

    inFrame = false;
    for (let i = 0; i < deferred.length; i++) deferred[i]?.();
    deferred.length = 0;
  };

  const scheduler: Scheduler = {
    register,
    frame,
    ctx,
    paused: false,
    get profile() {
      return profile;
    },
    set profile(on: boolean) {
      profile = on;
      if (!on) {
        phaseMs.fill(0);
        phaseLastMs.fill(0);
      }
    },
    phaseMs,
    phaseLastMs,
    get droppedS() {
      return droppedS;
    },
    systems: () =>
      buckets.flat().map((e) => ({
        id: e.system.id,
        phase: e.system.phase,
        enabled: e.system.enabled,
        ready: e.ready,
        ms: e.ms,
        lastMs: e.lastMs,
        lastFrame: e.lastFrame,
      })),
    clear: () => {
      for (const entry of [...byId.values()]) unregister(entry);
    },
  };
  return scheduler;
}
