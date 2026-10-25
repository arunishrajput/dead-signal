/** Terrain chunk meshes and streaming (ARCHITECTURE §10.2). Lengths in meters. */
export type TerrainTuning = {
  /** Cells per chunk side at LOD 0 (1 m cells in a 64 m chunk); LOD 1 and LOD 2 halve it. */
  readonly lod0Cells: number;
  /**
   * How far each LOD's skirts hang below its edges. Deep enough to close the worst crack between
   * a LOD and the next coarser one on steep, rough ground.
   */
  readonly skirtDepthM: readonly [number, number, number];
  /**
   * Slope (1 − normal.y) where bare rock starts and where it has taken over. The material blends
   * across it; footsteps count as rock past the middle.
   */
  readonly rockSlope: { readonly from: number; readonly full: number };
  /**
   * Distances are from the player to a chunk's nearest point. How far chunks load comes from the
   * quality tier (`viewDistanceRings` × chunk size, PRD §6.1); everything else is here.
   */
  readonly streaming: {
    /** LOD 0 up to the first distance, LOD 1 up to the second, LOD 2 beyond. */
    readonly lodM: readonly [number, number];
    readonly lodHysteresisM: number;
    /** Chunks unload this far beyond the load distance (one chunk: no thrash at an edge). */
    readonly loadHysteresisM: number;
    /** Heightfield colliders within this distance (about two chunk rings, ARCHITECTURE §10.2). */
    readonly colliderM: number;
    readonly colliderHysteresisM: number;
    /** While playing: builds per frame and main-thread budget (PRD §6.1: 1.5 ms, cap 2). */
    readonly buildsPerFrame: number;
    readonly budgetMs: number;
    /** Until the area around the spawn has loaded (behind the loading screen). */
    readonly loadingBuildsPerFrame: number;
    readonly loadingBudgetMs: number;
    /** Jobs in flight beyond one per worker, so no worker waits for the next job. */
    readonly extraInFlight: number;
    readonly priority: {
      readonly viewBonusM: number;
      readonly moveBonusM: number;
      readonly colliderBonusM: number;
    };
    /** The world is ready to play once every chunk within this distance is built as wanted. */
    readonly readyRadiusM: number;
  };
};

export const TERRAIN_TUNING: TerrainTuning = {
  lod0Cells: 64,
  skirtDepthM: [2, 4, 8],
  rockSlope: { from: 0.22, full: 0.42 },
  streaming: {
    lodM: [64, 192],
    lodHysteresisM: 16,
    loadHysteresisM: 64,
    colliderM: 128,
    colliderHysteresisM: 32,
    buildsPerFrame: 1,
    budgetMs: 1.5,
    loadingBuildsPerFrame: 8,
    loadingBudgetMs: 12,
    extraInFlight: 1,
    priority: { viewBonusM: 48, moveBonusM: 32, colliderBonusM: 160 },
    readyRadiusM: 128,
  },
};
