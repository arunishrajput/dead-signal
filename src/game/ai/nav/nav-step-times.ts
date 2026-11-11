/** The main thread's nav steps (`nav-tiles.ts`). */
export type NavStepKind = 'remove' | 'unpack' | 'add' | 'replace' | 'start' | 'gather';

/** Timings, ms: the worst of each step, the worker's builds, and frames of nav work. */
export type NavStepTimes = {
  readonly worker: { readonly count: number; readonly meanMs: number; readonly maxMs: number };
  readonly stepMaxMs: Readonly<Record<NavStepKind, number>>;
  /** The longest and the latest frame of nav work, and how many went over the budget. */
  readonly frameMaxMs: number;
  readonly frameLastMs: number;
  readonly frames: number;
  readonly overBudget: number;
};

/** A step's cost before one is measured, ms (P13.1's Vitest and browser numbers). */
const FIRST_GUESS: Readonly<Record<NavStepKind, number>> = {
  remove: 0.3,
  unpack: 0.3,
  add: 0.2,
  replace: 0.5,
  start: 0.1,
  gather: 0.2,
};

export function createStepTimes(budgetMs: number): {
  /** What the step will likely cost: its worst so far, or a first guess. */
  estimate(kind: NavStepKind): number;
  record(kind: NavStepKind, ms: number): void;
  worker(ms: number): void;
  frame(ms: number): void;
  read(): NavStepTimes;
  reset(): void;
} {
  const max: Record<NavStepKind, number> = {
    remove: 0,
    unpack: 0,
    add: 0,
    replace: 0,
    start: 0,
    gather: 0,
  };
  let workerCount = 0;
  let workerSumMs = 0;
  let workerMaxMs = 0;
  let frameMaxMs = 0;
  let frameLastMs = 0;
  let frames = 0;
  let overBudget = 0;
  return {
    estimate: (kind) => max[kind] || FIRST_GUESS[kind],
    record(kind, ms) {
      if (ms > max[kind]) max[kind] = ms;
    },
    worker(ms) {
      workerCount++;
      workerSumMs += ms;
      workerMaxMs = Math.max(workerMaxMs, ms);
    },
    frame(ms) {
      frameLastMs = ms;
      frameMaxMs = Math.max(frameMaxMs, ms);
      frames++;
      if (ms > budgetMs) overBudget++;
    },
    read: () => ({
      worker: {
        count: workerCount,
        meanMs: workerCount ? workerSumMs / workerCount : 0,
        maxMs: workerMaxMs,
      },
      stepMaxMs: { ...max },
      frameMaxMs,
      frameLastMs,
      frames,
      overBudget,
    }),
    reset() {
      for (const kind of Object.keys(max) as NavStepKind[]) max[kind] = 0;
      workerCount = 0;
      workerSumMs = 0;
      workerMaxMs = 0;
      frameMaxMs = 0;
      frameLastMs = 0;
      frames = 0;
      overBudget = 0;
    },
  };
}
