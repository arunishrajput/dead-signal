/**
 * Navmesh build settings (ADR-0007): the agent, the voxel grid and the tile grid, in world units.
 * Pure data, shared by the main thread (the navmesh's tile grid, queries) and the navmesh worker
 * (tile generation). The game fills it from its tuning (`content/tuning/nav.ts`).
 */
export type NavAgent = {
  readonly radiusM: number;
  readonly heightM: number;
  /** The highest ledge it steps up or down. */
  readonly climbM: number;
  readonly maxSlopeDeg: number;
};

export type NavBuildConfig = {
  readonly agent: NavAgent;
  /** Voxel size across (x, z) and up (y). */
  readonly cellSizeM: number;
  readonly cellHeightM: number;
  /** One tile per square of this side; tile (0, 0) starts at (originX, originZ). */
  readonly tileSizeM: number;
  readonly originX: number;
  readonly originZ: number;
  /** Voxels past the agent's radius that a tile reads beyond its edges (Recast: radius + 3). */
  readonly borderExtraVoxels: number;
  /** Regions smaller than this (voxels) are dropped; smaller than `mergeRegionArea`, merged. */
  readonly minRegionArea: number;
  readonly mergeRegionArea: number;
  /** How far a simplified contour may stray from the raw one, voxels. */
  readonly maxSimplificationError: number;
  readonly maxEdgeLengthM: number;
  /** 3 to 6. */
  readonly maxVerticesPerPoly: number;
  /** Height samples for the detail mesh this far apart (0: none), and their allowed error. */
  readonly detailSampleDistanceM: number;
  readonly detailSampleMaxErrorM: number;
};

/** The build settings in voxels, as navcat's generation steps take them. */
export type NavVoxels = {
  readonly walkableRadius: number;
  readonly walkableHeight: number;
  readonly walkableClimb: number;
  readonly border: number;
  readonly tileSize: number;
  readonly maxEdgeLength: number;
};

export function navVoxels(config: NavBuildConfig): NavVoxels {
  const { agent, cellSizeM, cellHeightM } = config;
  const walkableRadius = Math.ceil(agent.radiusM / cellSizeM);
  return {
    walkableRadius,
    walkableHeight: Math.ceil(agent.heightM / cellHeightM),
    walkableClimb: Math.floor(agent.climbM / cellHeightM),
    border: walkableRadius + config.borderExtraVoxels,
    tileSize: Math.round(config.tileSizeM / cellSizeM),
    maxEdgeLength: Math.round(config.maxEdgeLengthM / cellSizeM),
  };
}

/** A tile's square in world space, x0/z0 inclusive. */
export type NavTileRect = { x0: number; z0: number; x1: number; z1: number };

/** The tile's square (without the border) into `out`. */
export function tileRect(
  config: NavBuildConfig,
  tx: number,
  tz: number,
  out: NavTileRect = { x0: 0, z0: 0, x1: 0, z1: 0 },
): NavTileRect {
  out.x0 = config.originX + tx * config.tileSizeM;
  out.z0 = config.originZ + tz * config.tileSizeM;
  out.x1 = out.x0 + config.tileSizeM;
  out.z1 = out.z0 + config.tileSizeM;
  return out;
}

/** The tile's square grown by the border the generation reads (its input geometry's extent). */
export function tileInputRect(
  config: NavBuildConfig,
  tx: number,
  tz: number,
  out: NavTileRect = { x0: 0, z0: 0, x1: 0, z1: 0 },
): NavTileRect {
  tileRect(config, tx, tz, out);
  const pad = navVoxels(config).border * config.cellSizeM;
  out.x0 -= pad;
  out.z0 -= pad;
  out.x1 += pad;
  out.z1 += pad;
  return out;
}

/** The tile column holding world x (or row holding z, with `originZ`). */
export function tileIndex(origin: number, tileSizeM: number, v: number): number {
  return Math.floor((v - origin) / tileSizeM);
}
