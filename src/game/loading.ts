/** Loading steps of a game session (ARCHITECTURE §5.1), in the order they complete. */
export const LOAD_STEPS = ['code', 'renderer', 'world', 'shaders', 'firstFrame'] as const;
export type LoadStep = (typeof LOAD_STEPS)[number];

/**
 * Share of the progress bar per step, roughly by how long each takes on a cold load. They sum
 * to 1. Later phases add asset groups and chunk streaming as their own steps.
 */
const WEIGHTS: Readonly<Record<LoadStep, number>> = {
  code: 0.35,
  renderer: 0.15,
  world: 0.2,
  shaders: 0.2,
  firstFrame: 0.1,
};

/** Progress in [0, 1] from the completed steps. Pure. */
export function loadProgress(done: ReadonlySet<LoadStep>): number {
  let total = 0;
  for (const step of done) total += WEIGHTS[step];
  return Math.min(1, total);
}

/** The first step not yet done (what the loading screen names), or null when all are. */
export function pendingStep(done: ReadonlySet<LoadStep>): LoadStep | null {
  return LOAD_STEPS.find((s) => !done.has(s)) ?? null;
}
