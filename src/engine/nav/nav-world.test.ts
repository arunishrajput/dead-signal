import { addTile, buildTile, createNavMesh, removeTile } from 'navcat';
import { describe, expect, it } from 'vitest';
import type { NavBuildConfig } from './config';
import { tileInputRect } from './config';
import type { NavVec3 } from './nav-query';
import type { NavWorld } from './nav-world';
import { createNavWorld } from './nav-world';
import { createShapeSetBuilder } from './shapes';
import { soup, TEST_CONFIG } from './test-geometry';
import type { NavTileInput } from './tile-gen';
import { generateNavTile } from './tile-gen';
import { packedBuffers, packTile, unpackTile } from './tile-pack';
import { solidsOf, triangulateShapes } from './triangulate';

const OPTIONS = {
  originX: TEST_CONFIG.originX,
  originZ: TEST_CONFIG.originZ,
  tileSizeM: TEST_CONFIG.tileSizeM,
  searchM: 2,
  searchHeightM: 3,
  maxPathPoints: 64,
};
// Tiles (16, 16) and (17, 16): x 0–64 and 64–128, z 0–64.
const TZ = 16;

/** Two tiles over one ground, with a wall right across both at z = 32 (no way round). */
function walled(): { world: NavWorld; input: NavTileInput } {
  const s = soup();
  s.quad(-2, -2, 130, 66, 0);
  s.box(64, 1.5, 32, 66, 1.5, 0.2);
  // A crate on the south side, in tile 16.
  s.box(20, 1, 10, 2, 1, 2);
  const input = s.done();
  const world = createNavWorld(OPTIONS);
  for (const tx of [16, 17]) world.setTile(tx, TZ, generateNavTile(input, tx, TZ, TEST_CONFIG));
  return { world, input };
}

const v = (x: number, y: number, z: number): NavVec3 => ({ x, y, z });

describe('createNavWorld', () => {
  it('answers null and false with no tiles', () => {
    const world = createNavWorld(OPTIONS);
    const out = v(0, 0, 0);
    expect(world.covers(10, 10)).toBe(false);
    expect(world.closest(v(10, 0, 10), out)).toBe(false);
    expect(world.path(v(10, 0, 10), v(20, 0, 20))).toBeNull();
    expect(world.randomAround(v(10, 0, 10), 5, Math.random, out)).toBe(false);
    expect(world.walkable(v(10, 0, 10), v(20, 0, 20))).toBe(false);
    expect(world.version).toBe(0);
  });

  it('covers its tiles (empty ones too), and paths cross a tile border', () => {
    const { world } = walled();
    expect(world.tiles).toBe(2);
    expect(world.covers(10, 10)).toBe(true);
    expect(world.covers(100, 50)).toBe(true);
    expect(world.covers(130, 10)).toBe(false);
    world.setTile(18, TZ, null);
    expect(world.covers(130, 10)).toBe(true);
    // Along z = 10, straight through the crate (x 18–22, z 8–12).
    const path = world.path(v(10, 0, 10), v(110, 0, 10));
    expect(path).not.toBeNull();
    expect(path?.partial).toBe(false);
    const last = path?.points[path.points.length - 1];
    expect(last?.x).toBeCloseTo(110, 1);
    expect(path?.points.every((p) => p.link === null)).toBe(true);
    // The crate is in the way: the path bends round it.
    expect(path?.points.length).toBeGreaterThan(2);
  });

  it('snaps to the nearest walkable point, within the search distance only', () => {
    const { world } = walled();
    const out = v(0, 0, 0);
    // Inside the crate: snapped out past its faces plus the agent's radius.
    expect(world.closest(v(21.5, 0, 10), out)).toBe(true);
    expect(out.x).toBeGreaterThan(22.3);
    expect(world.closest(v(10, 0, 10), out)).toBe(true);
    expect(out.x).toBeCloseTo(10, 3);
    expect(out.z).toBeCloseTo(10, 3);
    // Halfway into the wall from the north: 1 m search reaches the mesh; 0.1 m doesn't.
    expect(world.closest(v(10, 0, 32), out, 1)).toBe(true);
    expect(world.closest(v(10, 0, 32), out, 0.1)).toBe(false);
  });

  it('finds random reachable points and walkable straight lines', () => {
    const { world } = walled();
    let seed = 7;
    const rand = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    const out = v(0, 0, 0);
    for (let i = 0; i < 20; i++) {
      expect(world.randomAround(v(40, 0, 20), 6, rand, out)).toBe(true);
      // Reachable from the south side only: never north of the wall.
      expect(out.z).toBeLessThan(32);
      const check = v(0, 0, 0);
      expect(world.closest(out, check, 0.05)).toBe(true);
    }
    expect(world.walkable(v(30, 0, 20), v(50, 0, 20))).toBe(true);
    // Through the crate, and through the wall: not.
    expect(world.walkable(v(15, 0, 10), v(25, 0, 10))).toBe(false);
    expect(world.walkable(v(40, 0, 25), v(40, 0, 40))).toBe(false);
  });

  it('routes through a link where the wall has no gap, and marks its corner with the id', () => {
    const { world } = walled();
    const from = v(40, 0, 20);
    const to = v(40, 0, 45);
    const blocked = world.path(from, to);
    expect(blocked?.partial).toBe(true);
    const before = world.version;
    world.addLink('door:test', { start: v(50, 0, 31), end: v(50, 0, 33), radiusM: 0.6 });
    expect(world.version).toBeGreaterThan(before);
    expect(world.linkConnected('door:test')).toBe(true);
    expect(world.linkStats()).toEqual({ connected: 1, total: 1 });
    const through = world.path(from, to);
    expect(through?.partial).toBe(false);
    const corner = through?.points.find((p) => p.link !== null);
    expect(corner?.link).toBe('door:test');
    expect(corner?.x).toBeCloseTo(50, 0);
    // Removed (a locked door), the way is shut again.
    expect(world.removeLink('door:test')).toBe(true);
    expect(world.path(from, to)?.partial).toBe(true);
    expect(world.linkStats()).toEqual({ connected: 0, total: 0 });
  });

  it('disconnects a link with its tile and reconnects it when the tile comes back', () => {
    const { world, input } = walled();
    world.addLink('door:edge', { start: v(100, 0, 31), end: v(100, 0, 33), radiusM: 0.6 });
    expect(world.linkConnected('door:edge')).toBe(true);
    const before = world.version;
    expect(world.removeTile(17, TZ)).toBe(true);
    expect(world.version).toBeGreaterThan(before);
    expect(world.covers(100, 20)).toBe(false);
    expect(world.linkConnected('door:edge')).toBe(false);
    expect(world.path(v(100, 0, 20), v(110, 0, 20))).toBeNull();
    world.setTile(17, TZ, generateNavTile(input, 17, TZ, TEST_CONFIG));
    expect(world.linkConnected('door:edge')).toBe(true);
    // A link over no tile stays unconnected.
    world.addLink('door:void', { start: v(500, 0, 31), end: v(500, 0, 33), radiusM: 0.6 });
    expect(world.linkStats()).toEqual({ connected: 1, total: 2 });
    world.clear();
    expect(world.tiles).toBe(0);
    expect(world.linkStats()).toEqual({ connected: 0, total: 0 });
  });

  it('caps a path’s corners and calls the cut path partial', () => {
    const { world } = walled();
    const path = world.path(v(10, 0, 10), v(110, 0, 10), 2);
    expect(path?.points).toHaveLength(2);
    expect(path?.partial).toBe(true);
  });

  it('takes tiles built in the worker (with their BV tree) as they are', () => {
    const { input } = walled();
    const params = generateNavTile(input, 16, TZ, TEST_CONFIG);
    expect(params).not.toBeNull();
    if (!params) return;
    const built = structuredClone(buildTile(params));
    const world = createNavWorld(OPTIONS);
    world.setTile(16, TZ, built);
    expect(world.path(v(10, 0, 20), v(40, 0, 20))?.partial).toBe(false);
  });
});

/** A 64 m chunk like the ADR's benchmark: 1 m terrain cells with 8 m of relief, 6 houses, 80 trunks. */
function chunkInput(config: NavBuildConfig, tx: number, tz: number): NavTileInput {
  const b = createShapeSetBuilder();
  const n = 64;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x0 = config.originX + (tx + dx) * 64;
      const z0 = config.originZ + (tz + dz) * 64;
      const heights = new Float32Array((n + 1) * (n + 1));
      for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
          const x = x0 + j;
          const z = z0 + i;
          heights[i + j * (n + 1)] = 4 * Math.sin(x / 9) * Math.cos(z / 13) + 4;
        }
      }
      b.heightfield({
        x: x0 + 32,
        y: 0,
        z: z0 + 32,
        nrows: n,
        ncols: n,
        scaleX: 64,
        scaleY: 1,
        scaleZ: 64,
        heights,
      });
    }
  }
  const x0 = config.originX + tx * 64;
  const z0 = config.originZ + tz * 64;
  for (let k = 0; k < 6; k++) {
    b.box(x0 + 8 + (k % 3) * 20, 4, z0 + 12 + Math.floor(k / 3) * 30, 3, 4, 4, 0, 0, 0, 1);
  }
  for (let k = 0; k < 80; k++) {
    const x = x0 + ((k * 37) % 61) + 1.5;
    const z = z0 + ((k * 53) % 59) + 2.5;
    b.round('capsule', x, 6, z, 3, 0.3, 0, 0, 0, 1);
  }
  const set = b.take();
  return {
    triangles: triangulateShapes(set, tileInputRect(config, tx, tz), 8),
    solids: solidsOf(set),
  };
}

describe('tile costs (logged; ADR-0007 budget: main-thread add ≤ 0.5 ms a frame)', () => {
  it('measures generation, BV tree, cloning and adding for a 3 × 3 block', () => {
    const times = {
      gen: [] as number[],
      bv: [] as number[],
      clone: [] as number[],
      packedClone: [] as number[],
      unpack: [] as number[],
      add: [] as number[],
    };
    const nav = createNavMesh();
    nav.origin = [OPTIONS.originX, 0, OPTIONS.originZ];
    nav.tileWidth = 64;
    nav.tileHeight = 64;
    let polys = 0;
    for (let tz = 16; tz < 19; tz++) {
      for (let tx = 16; tx < 19; tx++) {
        const input = chunkInput(TEST_CONFIG, tx, tz);
        let t0 = performance.now();
        const params = generateNavTile(input, tx, tz, TEST_CONFIG);
        times.gen.push(performance.now() - t0);
        expect(params).not.toBeNull();
        if (!params) continue;
        polys += params.polys.length;
        t0 = performance.now();
        const tile = buildTile(params);
        times.bv.push(performance.now() - t0);
        t0 = performance.now();
        structuredClone(tile);
        times.clone.push(performance.now() - t0);
        // What the worker posts instead: packed typed arrays, unpacked on the main thread.
        const packed = packTile(tile);
        t0 = performance.now();
        const copy = structuredClone(packed, { transfer: packedBuffers(packed) });
        times.packedClone.push(performance.now() - t0);
        t0 = performance.now();
        const unpacked = unpackTile(copy);
        times.unpack.push(performance.now() - t0);
        t0 = performance.now();
        addTile(nav, unpacked);
        times.add.push(performance.now() - t0);
      }
    }
    const fmt = (a: number[]): string =>
      `mean ${(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2)} max ${Math.max(...a).toFixed(2)}`;
    console.info(
      `[nav] 9 tiles, ${polys} polys: generate ${fmt(times.gen)} ms · BV tree ${fmt(times.bv)} ms · ` +
        `structuredClone ${fmt(times.clone)} ms · packed: transfer ${fmt(times.packedClone)} ms, ` +
        `unpack ${fmt(times.unpack)} ms · addTile ${fmt(times.add)} ms`,
    );
    expect(Object.keys(nav.tiles)).toHaveLength(9);
    // Replacing the middle tile (a rebuild): navcat's addTile removes the old one first.
    const middle = generateNavTile(chunkInput(TEST_CONFIG, 17, 17), 17, 17, TEST_CONFIG);
    if (!middle) return;
    const replace: number[] = [];
    const remove: number[] = [];
    const add: number[] = [];
    for (let i = 0; i < 5; i++) {
      const fresh = buildTile(middle);
      let t0 = performance.now();
      addTile(nav, fresh);
      replace.push(performance.now() - t0);
      t0 = performance.now();
      removeTile(nav, 17, 17, 0);
      remove.push(performance.now() - t0);
      const tile = buildTile(middle);
      t0 = performance.now();
      addTile(nav, tile);
      add.push(performance.now() - t0);
    }
    console.info(
      `[nav] middle tile: replace ${fmt(replace)} ms · remove ${fmt(remove)} ms · add ${fmt(add)} ms`,
    );
  });
});
