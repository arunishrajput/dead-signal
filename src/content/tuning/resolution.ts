/**
 * Auto quality and dynamic resolution (P8.4, ARCHITECTURE §9.5): the first-run benchmark that
 * settles the `auto` tier, and the controller that trims the render scale to hold the budget.
 */
export const RESOLUTION_TUNING = {
  benchmark: {
    /** Rendered seconds measured once the scene is warm (behind Click to begin, then in play). */
    durationS: 5,
    /** PRD §6.1: p95 ≤ 18 ms; judged on the 90th percentile so a hitch or two doesn't count. */
    budgetMs: 18,
    percentile: 0.9,
    /** Up to this factor over the budget: one tier down; more: two. */
    oneStepFactor: 1.6,
  },
  drs: {
    /** ARCHITECTURE §9.5: the scale on top of the tier's own, within [0.6, 1]. */
    minScale: 0.6,
    maxScale: 1,
    step: 0.1,
    budgetMs: 18,
    windowS: 1,
    /** More than this share of a window's frames over budget: one step down. */
    missShare: 0.1,
    /** A change reallocates every render target: let that pass before judging again. */
    cooldownS: 2,
    /** Seconds without misses before probing a step up; doubled after each failed probe. */
    probeAfterS: 6,
    maxProbeAfterS: 60,
  },
} as const;
