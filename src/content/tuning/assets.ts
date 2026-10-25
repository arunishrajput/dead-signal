/** Runtime asset system (ARCHITECTURE §18). */
export const ASSET_TUNING = {
  /**
   * How long an asset nobody holds stays loaded: long enough that a chunk crossing back over a
   * ring edge, or a remounted component, doesn't reload it.
   */
  graceMs: 10_000,
  /**
   * Anisotropic filtering for tiling texture sets (ground seen at grazing angles). 2, not 8: the
   * terrain samples 10 textures per pixel, and on the M4 Pro 8× cost ~5 ms of GPU time over 2×
   * full-screen (4× ~1.8 ms). Per-tier anisotropy is a P18 follow-up.
   */
  anisotropy: 2,
} as const;
