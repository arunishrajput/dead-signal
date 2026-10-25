import type { AssetId } from '../../generated/assets';

type SplatLayerTuning = {
  readonly texture: AssetId;
  readonly roughness: number;
  /** Use another layer's normal map (index), so one sample serves both. */
  readonly normalFrom?: number;
};

/** Terrain chunk meshes, material and streaming (ARCHITECTURE §9.1, §10.2). Lengths in meters. */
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
  /** The splat material (P4.7, `engine/render/tsl/splat.ts`). */
  readonly material: {
    /** One texture set per ground channel, in `GROUND_MATERIALS` order. */
    readonly layers: readonly [
      SplatLayerTuning,
      SplatLayerTuning,
      SplatLayerTuning,
      SplatLayerTuning,
    ];
    readonly rock: SplatLayerTuning;
    /** Noise added to the slope before the rock test, so rock edges aren't contour lines. */
    readonly rockSlopeNoise: number;
    /** Bare rock on the high rim, from one height to another, up to `max`. */
    readonly rockAbove: { readonly fromM: number; readonly fullM: number; readonly max: number };
    readonly blendHeight: number;
    readonly blendDepth: number;
    readonly breakup: { readonly scaleM: number; readonly amount: number };
    /** Anti-tiling: a low-frequency noise of this scale shifts the ground UVs by up to amountM. */
    readonly uvWarp: { readonly scaleM: number; readonly amountM: number };
    readonly detailFade: { readonly nearM: number; readonly farM: number };
    readonly macro: { readonly scaleM: number; readonly amount: number };
    /** How much water the ground soaks up when wet (0 metal … 1 raw soil). */
    readonly porosity: number;
  };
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
  rockSlope: { from: 0.12, full: 0.3 },
  material: {
    layers: [
      // Soft ground shares the forest floor's normals, hard ground the gravel's (2 samples, not 4).
      { texture: 'tex/grass-01', roughness: 0.95, normalFrom: 1 },
      { texture: 'tex/forest-floor-01', roughness: 0.95 },
      { texture: 'tex/mud-01', roughness: 0.85, normalFrom: 3 },
      { texture: 'tex/gravel-01', roughness: 0.9 },
    ],
    rock: { texture: 'tex/rock-01', roughness: 0.85 },
    rockSlopeNoise: 0.05,
    rockAbove: { fromM: 200, fullM: 320, max: 0.6 },
    blendHeight: 0.6,
    blendDepth: 0.18,
    breakup: { scaleM: 45, amount: 0.25 },
    uvWarp: { scaleM: 7, amountM: 0.9 },
    // Gone by the LOD-1 distance (64 m): far chunks have no normal maps, so the rings match.
    detailFade: { nearM: 24, farM: 60 },
    macro: { scaleM: 90, amount: 0.12 },
    porosity: 0.75,
  },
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
