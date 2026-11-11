import type { NavMesh, Vec3 } from 'navcat';
import {
  addTile,
  buildTile,
  createFindNearestPolyResult,
  createNavMesh,
  DEFAULT_QUERY_FILTER,
  FindPathResultFlags,
  findNearestPoly,
  findPath,
} from 'navcat';
import { describe, expect, it } from 'vitest';
import type { NavBuildConfig } from './config';
import { navVoxels, tileInputRect, tileRect } from './config';
import { soup, TEST_CONFIG } from './test-geometry';
import { generateNavTile } from './tile-gen';

function meshOf(config: NavBuildConfig): NavMesh {
  const nav = createNavMesh();
  nav.origin = [config.originX, 0, config.originZ];
  nav.tileWidth = config.tileSizeM;
  nav.tileHeight = config.tileSizeM;
  return nav;
}

const nearest = createFindNearestPolyResult();
/** True when (x, y, z) lies on the mesh (within 5 cm across). */
function onMesh(nav: NavMesh, x: number, y: number, z: number): boolean {
  const r = findNearestPoly(nearest, nav, [x, y, z], [0.05, 0.5, 0.05], DEFAULT_QUERY_FILTER);
  return r.success && Math.hypot(r.position[0] - x, r.position[2] - z) < 0.01;
}

// Tile (16, 16) is the one from the origin to +64 m on both axes.
const TX = 16;
const TZ = 16;

describe('generateNavTile', () => {
  it('voxelizes the brief’s agent: 2-voxel radius, border of 5, 256 voxels a side', () => {
    expect(navVoxels(TEST_CONFIG)).toEqual({
      walkableRadius: 2,
      walkableHeight: 18,
      walkableClimb: 4,
      border: 5,
      tileSize: 256,
      maxEdgeLength: 24,
    });
    expect(tileRect(TEST_CONFIG, TX, TZ)).toEqual({ x0: 0, z0: 0, x1: 64, z1: 64 });
    expect(tileInputRect(TEST_CONFIG, TX, TZ)).toEqual({
      x0: -1.25,
      z0: -1.25,
      x1: 65.25,
      z1: 65.25,
    });
  });

  it('keeps the agent out of a box: inside is off the mesh, around it is on', () => {
    const s = soup();
    s.quad(-2, -2, 66, 66, 0);
    s.box(20, 1, 30, 2, 1, 3);
    const t0 = performance.now();
    const params = generateNavTile(s.done(), TX, TZ, TEST_CONFIG);
    const ms = performance.now() - t0;
    console.info(`[nav] flat tile with a box: ${ms.toFixed(1)} ms`);
    expect(params).not.toBeNull();
    if (!params) return;
    expect(params.tileX).toBe(TX);
    expect(params.tileY).toBe(TZ);
    expect(params.bounds[0]).toBeCloseTo(0, 5);
    expect(params.bounds[3]).toBeCloseTo(64, 5);
    expect(params.polys.length).toBeGreaterThan(1);
    // Every vertex stays inside the tile (the border makes no polygons).
    for (let i = 0; i < params.vertices.length; i += 3) {
      expect(params.vertices[i]).toBeGreaterThanOrEqual(-1e-3);
      expect(params.vertices[i]).toBeLessThanOrEqual(64 + 1e-3);
    }
    const nav = meshOf(TEST_CONFIG);
    addTile(nav, buildTile(params));
    expect(onMesh(nav, 20, 0, 30)).toBe(false);
    expect(onMesh(nav, 21.8, 0, 30)).toBe(false);
    // The box's faces are 2 m (x) and 3 m (z) out; the agent keeps 0.35 m from them.
    expect(onMesh(nav, 23, 0, 30)).toBe(true);
    expect(onMesh(nav, 17, 0, 30)).toBe(true);
    expect(onMesh(nav, 20, 0, 34)).toBe(true);
    expect(onMesh(nav, 20, 0, 26)).toBe(true);
    // A path round the box goes round it.
    const path = findPath(nav, [16, 0, 30], [24, 0, 30], [0.5, 1, 0.5], DEFAULT_QUERY_FILTER);
    expect(path.success).toBe(true);
    expect(path.path.length).toBeGreaterThan(2);
    for (const p of path.path) {
      const inside = Math.abs(p.position[0] - 20) < 2.3 && Math.abs(p.position[2] - 30) < 3.3;
      expect(inside).toBe(false);
    }
  });

  it('returns null for a tile with nothing walkable', () => {
    const s = soup();
    // Ground far away from the tile.
    s.quad(200, 200, 210, 210, 0);
    expect(generateNavTile(s.done(), TX, TZ, TEST_CONFIG)).toBeNull();
    expect(
      generateNavTile(
        {
          triangles: { positions: new Float32Array(0), indices: new Uint32Array(0) },
          solids: null,
        },
        TX,
        TZ,
        TEST_CONFIG,
      ),
    ).toBeNull();
  });

  it('builds neighbouring tiles apart that meet: a path crosses the border', () => {
    // One ground and a wall across both tiles with a gap at the border, built twice.
    const s = soup();
    s.quad(-2, -2, 130, 66, 2.5);
    s.box(64, 3.5, 20, 30, 1, 0.3);
    const input = s.done();
    const times: number[] = [];
    const tiles = [TX, TX + 1].map((tx) => {
      const t0 = performance.now();
      const params = generateNavTile(input, tx, TZ, TEST_CONFIG);
      times.push(performance.now() - t0);
      return params;
    });
    console.info(`[nav] two tiles: ${times.map((t) => t.toFixed(1)).join(' + ')} ms`);
    const nav = meshOf(TEST_CONFIG);
    for (const params of tiles) {
      expect(params).not.toBeNull();
      if (params) addTile(nav, buildTile(params));
    }
    const from: Vec3 = [50, 2.5, 10];
    const to: Vec3 = [80, 2.5, 10];
    const result = findPath(nav, from, to, [0.5, 1, 0.5], DEFAULT_QUERY_FILTER);
    expect(result.success).toBe(true);
    expect(result.flags & FindPathResultFlags.PARTIAL_PATH).toBe(0);
    const end = result.path[result.path.length - 1]?.position;
    expect(end?.[0]).toBeCloseTo(80, 1);
    // Round the wall's end, not through it: from z 10 to beyond z 20 isn't needed, so it stays south.
    for (const p of result.path) expect(p.position[2]).toBeLessThan(19.5);
    // And north of the wall to south of it goes round its far end (x > 94).
    const round = findPath(nav, [70, 2.5, 30], [70, 2.5, 10], [0.5, 1, 0.5], DEFAULT_QUERY_FILTER);
    expect(round.success).toBe(true);
    expect(round.flags & FindPathResultFlags.PARTIAL_PATH).toBe(0);
    expect(round.path.some((p) => p.position[0] > 94 || p.position[0] < 34)).toBe(true);
  });
});
