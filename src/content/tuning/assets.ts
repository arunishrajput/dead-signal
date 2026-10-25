/** Runtime asset system (ARCHITECTURE §18). */
export const ASSET_TUNING = {
  /**
   * How long an asset nobody holds stays loaded: long enough that a chunk crossing back over a
   * ring edge, or a remounted component, doesn't reload it.
   */
  graceMs: 10_000,
  /** Anisotropic filtering for tiling texture sets (ground seen at grazing angles). */
  anisotropy: 8,
} as const;
