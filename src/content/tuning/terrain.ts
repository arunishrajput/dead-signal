/** Terrain chunk meshes (ARCHITECTURE §10.2). Lengths in meters. */
export type TerrainTuning = {
  /** Cells per chunk side at LOD 0 (1 m cells in a 64 m chunk); LOD 1 and LOD 2 halve it. */
  readonly lod0Cells: number;
  /**
   * How far each LOD's skirts hang below its edges. Deep enough to close the worst crack between
   * a LOD and the next coarser one on steep, rough ground.
   */
  readonly skirtDepthM: readonly [number, number, number];
};

export const TERRAIN_TUNING: TerrainTuning = {
  lod0Cells: 64,
  skirtDepthM: [2, 4, 8],
};
