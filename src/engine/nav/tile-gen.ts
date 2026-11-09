/**
 * One navmesh tile from the triangles under it (ADR-0007). The steps are navcat's per-tile
 * generation (`buildNavMeshTile` in `navcat/blocks`, MIT, by Isaac Mason, after Recast's
 * `Sample_TileMesh`), ejected because navcat doesn't export it and because our input is already
 * one tile's triangles (no chunky tri-mesh). Pure: runs in the navmesh worker and in Vitest.
 *
 * The input must cover the tile plus its border (`tileInputRect`): the border lets erosion see
 * obstacles just past the edge, so neighbouring tiles built apart meet edge to edge. Polygons are
 * only made inside the tile itself.
 */
import type { BuildContextState, Heightfield, NavMeshTileParams, Vec3 } from 'navcat';
import {
  BuildContext,
  buildCompactHeightfield,
  buildContours,
  buildDistanceField,
  buildPolyMesh,
  buildPolyMeshDetail,
  buildRegions,
  ContourBuildFlags,
  createHeightfield,
  erodeWalkableArea,
  filterLedgeSpans,
  filterLowHangingWalkableObstacles,
  filterWalkableLowHeightSpans,
  markWalkableTriangles,
  NULL_AREA,
  polyMeshDetailToTileDetailMesh,
  polyMeshToTilePolys,
  rasterizeBox,
  rasterizeCapsule,
  rasterizeConvex,
  rasterizeCylinder,
  rasterizeSphere,
  rasterizeTriangles,
  WALKABLE_AREA,
} from 'navcat';
import type { NavBuildConfig } from './config';
import { navVoxels, tileRect } from './config';
import type { NavShapeSet } from './shapes';
import { BALL_STRIDE, BOX_STRIDE, ROUND_STRIDE, rotate } from './shapes';

/** Triangles in world space: counter-clockwise seen from their walkable side (y up). */
export type NavTriangles = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

/**
 * Closed shapes whose insides are solid. The voxelizer only sees surfaces, so a box standing on
 * the ground would leave the ground inside it walkable (a floor under a 2 m lid); these fill
 * their volume with non-walkable spans after the surfaces, keeping a walkable top where the
 * triangles made one (spans merge, and a merged span keeps the higher top's area).
 */
export type NavSolids = Pick<NavShapeSet, 'boxes' | 'capsules' | 'cylinders' | 'balls'> & {
  /** Convex hulls as closed triangle meshes. */
  readonly hulls: readonly NavTriangles[];
};

export type NavTileInput = {
  readonly triangles: NavTriangles;
  readonly solids: NavSolids | null;
};

/** The walkable polygons' area id and flags (navcat's default filter passes any flag). */
const GROUND_AREA = 0;
const GROUND_FLAGS = 1;

const _c: Vec3 = [0, 0, 0];
const _a: Vec3 = [0, 0, 0];
const _b: Vec3 = [0, 0, 0];
const _edges: Vec3[] = [
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
];
const _r = { x: 0, y: 0, z: 0 };

function fillSolids(
  ctx: BuildContextState,
  heightfield: Heightfield,
  solids: NavSolids,
  merge: number,
): void {
  const { boxes, capsules, cylinders, balls, hulls } = solids;
  for (let i = 0; i + BOX_STRIDE <= boxes.length; i += BOX_STRIDE) {
    const qx = boxes[i + 6] ?? 0;
    const qy = boxes[i + 7] ?? 0;
    const qz = boxes[i + 8] ?? 0;
    const qw = boxes[i + 9] ?? 1;
    for (let axis = 0; axis < 3; axis++) {
      const h = boxes[i + 3 + axis] ?? 0;
      rotate(_r, axis === 0 ? h : 0, axis === 1 ? h : 0, axis === 2 ? h : 0, qx, qy, qz, qw);
      const e = _edges[axis] ?? _c;
      e[0] = _r.x;
      e[1] = _r.y;
      e[2] = _r.z;
    }
    _c[0] = boxes[i] ?? 0;
    _c[1] = boxes[i + 1] ?? 0;
    _c[2] = boxes[i + 2] ?? 0;
    rasterizeBox(heightfield, _c, _edges, NULL_AREA, merge, ctx);
  }
  const rounds = (list: Float32Array, capsule: boolean): void => {
    for (let i = 0; i + ROUND_STRIDE <= list.length; i += ROUND_STRIDE) {
      const half = list[i + 3] ?? 0;
      const radius = list[i + 4] ?? 0;
      rotate(
        _r,
        0,
        half,
        0,
        list[i + 5] ?? 0,
        list[i + 6] ?? 0,
        list[i + 7] ?? 0,
        list[i + 8] ?? 1,
      );
      const cx = list[i] ?? 0;
      const cy = list[i + 1] ?? 0;
      const cz = list[i + 2] ?? 0;
      _a[0] = cx - _r.x;
      _a[1] = cy - _r.y;
      _a[2] = cz - _r.z;
      _b[0] = cx + _r.x;
      _b[1] = cy + _r.y;
      _b[2] = cz + _r.z;
      if (capsule) rasterizeCapsule(heightfield, _a, _b, radius, NULL_AREA, merge, ctx);
      else rasterizeCylinder(heightfield, _a, _b, radius, NULL_AREA, merge, ctx);
    }
  };
  rounds(capsules, true);
  rounds(cylinders, false);
  for (let i = 0; i + BALL_STRIDE <= balls.length; i += BALL_STRIDE) {
    _c[0] = balls[i] ?? 0;
    _c[1] = balls[i + 1] ?? 0;
    _c[2] = balls[i + 2] ?? 0;
    rasterizeSphere(heightfield, _c, balls[i + 3] ?? 0, NULL_AREA, merge, ctx);
  }
  for (const hull of hulls) {
    if (hull.indices.length < 3) continue;
    rasterizeConvex(
      heightfield,
      Array.from(hull.positions),
      Array.from(hull.indices),
      NULL_AREA,
      merge,
      ctx,
    );
  }
}

/**
 * Builds tile (tx, tz) from the triangles (and solids); null when nothing under it is walkable.
 * The y range is snapped to whole voxels from 0 so neighbouring tiles quantize heights alike.
 */
export function generateNavTile(
  input: NavTileInput,
  tx: number,
  tz: number,
  config: NavBuildConfig,
): NavMeshTileParams | null {
  const { positions, indices } = input.triangles;
  const triangles = Math.floor(indices.length / 3);
  if (triangles === 0) return null;
  const { cellSizeM, cellHeightM, agent } = config;
  const v = navVoxels(config);

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < positions.length; i += 3) {
    const y = positions[i] ?? 0;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  minY = (Math.floor(minY / cellHeightM) - 1) * cellHeightM;
  maxY = (Math.ceil(maxY / cellHeightM) + 1) * cellHeightM + agent.heightM;

  const rect = tileRect(config, tx, tz);
  const pad = v.border * cellSizeM;
  const bounds: [number, number, number, number, number, number] = [
    rect.x0 - pad,
    minY,
    rect.z0 - pad,
    rect.x1 + pad,
    maxY,
    rect.z1 + pad,
  ];
  const ctx = BuildContext.create();
  const side = v.tileSize + v.border * 2;
  const heightfield = createHeightfield(side, side, bounds, cellSizeM, cellHeightM);

  const areas = new Uint8Array(triangles);
  markWalkableTriangles(positions, indices, areas, agent.maxSlopeDeg);
  rasterizeTriangles(ctx, heightfield, positions, indices, areas, v.walkableClimb);
  if (input.solids) fillSolids(ctx, heightfield, input.solids, v.walkableClimb);

  filterLowHangingWalkableObstacles(heightfield, v.walkableClimb);
  filterLedgeSpans(heightfield, v.walkableHeight, v.walkableClimb);
  filterWalkableLowHeightSpans(heightfield, v.walkableHeight);

  const compact = buildCompactHeightfield(ctx, v.walkableHeight, v.walkableClimb, heightfield);
  erodeWalkableArea(v.walkableRadius, compact);
  buildDistanceField(compact);
  buildRegions(ctx, compact, v.border, config.minRegionArea, config.mergeRegionArea);
  const contours = buildContours(
    ctx,
    compact,
    config.maxSimplificationError,
    v.maxEdgeLength,
    ContourBuildFlags.CONTOUR_TESS_WALL_EDGES,
  );
  const polyMesh = buildPolyMesh(ctx, contours, config.maxVerticesPerPoly);
  if (polyMesh.nPolys === 0 || polyMesh.nVertices === 0) return null;
  for (let p = 0; p < polyMesh.nPolys; p++) {
    if (polyMesh.areas[p] === WALKABLE_AREA) polyMesh.areas[p] = GROUND_AREA;
    if (polyMesh.areas[p] === GROUND_AREA) polyMesh.flags[p] = GROUND_FLAGS;
  }
  const detail = buildPolyMeshDetail(
    ctx,
    polyMesh,
    compact,
    config.detailSampleDistanceM,
    config.detailSampleMaxErrorM,
  );
  const tilePolys = polyMeshToTilePolys(polyMesh);
  const tileDetail = polyMeshDetailToTileDetailMesh(tilePolys.polys, detail);
  return {
    bounds: polyMesh.bounds,
    vertices: tilePolys.vertices,
    polys: tilePolys.polys,
    detailMeshes: tileDetail.detailMeshes,
    detailVertices: tileDetail.detailVertices,
    detailTriangles: tileDetail.detailTriangles,
    tileX: tx,
    tileY: tz,
    tileLayer: 0,
    cellSize: cellSizeM,
    cellHeight: cellHeightM,
    walkableHeight: agent.heightM,
    walkableRadius: agent.radiusM,
    walkableClimb: agent.climbM,
  };
}
