import type { NavTuning } from '@content/tuning/nav';
import type { NavBuildConfig } from '@engine/nav/config';
import type { NavWorldOptions } from '@engine/nav/nav-world';

/** The tile grid: the open world's chunks, or the tuning's grid in test levels. */
export type NavGrid = {
  readonly originX: number;
  readonly originZ: number;
  readonly tileSizeM: number;
};

/** The open world's chunk grid as the navmesh's tile grid (one tile per chunk). */
export function gridOfWorld(grid: {
  readonly halfExtentM: number;
  readonly chunkSizeM: number;
}): NavGrid {
  return { originX: -grid.halfExtentM, originZ: -grid.halfExtentM, tileSizeM: grid.chunkSizeM };
}

export function gridOfLevel(tuning: NavTuning): NavGrid {
  const { originM, tileSizeM } = tuning.levelGrid;
  return { originX: originM, originZ: originM, tileSizeM };
}

export function navBuildConfig(tuning: NavTuning, grid: NavGrid): NavBuildConfig {
  return {
    agent: tuning.agent,
    cellSizeM: tuning.voxel.cellSizeM,
    cellHeightM: tuning.voxel.cellHeightM,
    tileSizeM: grid.tileSizeM,
    originX: grid.originX,
    originZ: grid.originZ,
    borderExtraVoxels: tuning.borderExtraVoxels,
    minRegionArea: tuning.regions.minArea,
    mergeRegionArea: tuning.regions.mergeArea,
    maxSimplificationError: tuning.polys.maxSimplificationError,
    maxEdgeLengthM: tuning.polys.maxEdgeLengthM,
    maxVerticesPerPoly: tuning.polys.maxVerticesPerPoly,
    detailSampleDistanceM: tuning.detail.sampleDistanceM,
    detailSampleMaxErrorM: tuning.detail.sampleMaxErrorM,
  };
}

export function navWorldOptions(tuning: NavTuning, grid: NavGrid): NavWorldOptions {
  return { ...grid, ...tuning.query };
}
