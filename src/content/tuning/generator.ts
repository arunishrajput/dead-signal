/**
 * The station's diesel generator (P17.4, GDD §4 Night 5: "the diesel generator puzzle (fuel,
 * crank, timing)"): fuelled, cranked with the starting handle, it coughs every `coughEveryS`;
 * a crank within `windowS` after a cough counts, `hitsToCatch` in a row and it catches. A miss
 * starts the count again; left alone `giveUpS`, the flywheel runs down.
 */
export const GENERATOR_TUNING = {
  coughEveryS: 1.3,
  windowS: 0.5,
  hitsToCatch: 3,
  giveUpS: 6,
} as const;
