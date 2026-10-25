/**
 * World bounds (BUILD_PLAN P4.8, GDD §6.1: "the signal ends where the town ends"). Soft: the fog
 * thickens toward the playable edge (and the radio drowns in static there, P9). Hard: invisible
 * walls along the playable square and the steep rim. Lengths in meters.
 */
export type BoundsTuning = {
  /**
   * Distance fog everywhere (exponential², density per m): fades the terrain out before the load
   * edge (≈ 81% fog at 320 m). Temporary until the fog and atmosphere of P7.
   */
  readonly fogDensity: number;
  /** The fog thickens to this at the playable edge, starting `edgeRampM` inside it. */
  readonly edgeFogDensity: number;
  readonly edgeRampM: number;
  /** Invisible walls on the playable square's sides. */
  readonly wall: {
    readonly bottomM: number;
    readonly heightM: number;
    readonly thicknessM: number;
  };
  readonly recovery: {
    /** Feet this far below the terrain count as fallen through. */
    readonly belowGroundM: number;
    /** Feet this far outside the playable square count as out of bounds. */
    readonly outsideM: number;
    /** A position counts as safe within this height of the ground, this far inside the edge. */
    readonly safeHeightM: number;
    readonly safeInsetM: number;
    /** How often the last safe position is recorded, s. */
    readonly safeIntervalS: number;
  };
};

export const BOUNDS_TUNING: BoundsTuning = {
  fogDensity: 0.0041,
  edgeFogDensity: 0.03,
  edgeRampM: 140,
  wall: { bottomM: -200, heightM: 1200, thicknessM: 4 },
  recovery: {
    belowGroundM: 8,
    outsideM: 6,
    safeHeightM: 1.5,
    safeInsetM: 2,
    safeIntervalS: 0.5,
  },
};
