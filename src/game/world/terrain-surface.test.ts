import { WETNESS_TUNING } from '@content/tuning/wetness';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { createSurfaceMap } from './surface-map';
import { createTerrainSurface, puddleAt } from './terrain-surface';
import { createOpenWorld } from './world-level';

const world = createOpenWorld(KALAGHAT);

describe('createTerrainSurface', () => {
  it('hears the dominant ground: gravel on the chowk, dirt in the forest, mud on the river bank', () => {
    const surface = createTerrainSurface(world);
    expect(surface(0, 0)).toBe('gravel');
    // A flat-ish forest spot on the valley floor, west of town.
    expect(surface(-520, -100)).toBe('dirt');
    const [river] = world.terrain.channels;
    const k = Math.floor((river?.line.count ?? 0) / 2);
    expect(surface(river?.line.x[k] ?? 0, river?.line.z[k] ?? 0)).toBe('mud');
  });

  it('hears the paved road on its carriageway and the verge beside it', () => {
    const surface = createTerrainSurface(world);
    const highway = world.terrain.roads[KALAGHAT.roads.findIndex((r) => r.id === 'road:highway')];
    if (!highway) throw new Error('no highway');
    const k = Math.floor(highway.line.count / 3);
    const x = highway.line.x[k] ?? 0;
    const z = highway.line.z[k] ?? 0;
    expect(surface(x, z)).toBe('stone');
    // 5 m to the side: off the 7 m carriageway, on the gravel verge.
    const dx = (highway.line.x[k + 1] ?? 0) - x;
    const dz = (highway.line.z[k + 1] ?? 0) - z;
    const len = Math.hypot(dx, dz);
    expect(surface(x - (dz / len) * 5, z + (dx / len) * 5)).toBe('gravel');
  });

  it('hears rock on steep slopes', () => {
    const surface = createTerrainSurface(world);
    // Find a steep spot on the eastern gorge walls.
    let found: string | null = null;
    for (let x = 760; x < 940 && !found; x += 3) {
      const h0 = world.terrain.height(x - 1, 0);
      const h1 = world.terrain.height(x + 1, 0);
      if (Math.abs(h1 - h0) / 2 > 1.2) found = surface(x, 0);
    }
    expect(found).toBe('stone');
  });

  it('answers a query near the previous one from its cache', () => {
    const surface = createTerrainSurface(world);
    expect(surface(0, 0)).toBe('gravel');
    // 0.1 m away: the same answer without sampling again (even across a boundary).
    expect(surface(0.1, 0.1)).toBe('gravel');
  });
});

describe('surface map', () => {
  it('resolves positional surfaces and fixed ones', () => {
    const map = createSurfaceMap();
    map.set(1, 'tin');
    map.set(2, (x) => (x < 0 ? 'mud' : 'grass'));
    expect(map.get(1, 5, 5)).toBe('tin');
    expect(map.get(2, -1, 0)).toBe('mud');
    expect(map.get(2, 1, 0)).toBe('grass');
    expect(map.get(3)).toBe('stone');
    expect(map.get(null)).toBe('stone');
    map.delete(2);
    expect(map.get(2, -1, 0)).toBe('stone');
  });
});

describe('puddles underfoot', () => {
  const p = WETNESS_TUNING.terrainPuddles;

  it('appear only when wet enough, only on flat ground, in noise patches', () => {
    // Somewhere flat on the chowk there's a patch: find it, wet.
    let spot: [number, number] | null = null;
    for (let x = -60; x <= 60 && !spot; x += 0.5) {
      for (let z = -60; z <= 60 && !spot; z += 0.5) {
        if (puddleAt(x, z, 1, 1, p) > 0.9) spot = [x, z];
      }
    }
    if (!spot) throw new Error('no puddle patch near the chowk');
    const [x, z] = spot;
    expect(puddleAt(x, z, 1, 0.3, p)).toBe(0); // not wet enough yet
    expect(puddleAt(x, z, 0.9, 1, p)).toBe(0); // a slope
    // `cover` is a threshold on Perlin noise (which rarely strays past ±0.45), not an area: the
    // drawn puddles cover a few percent of flat, soaked ground.
    let covered = 0;
    let n = 0;
    for (let i = -100; i < 100; i += 1.7) {
      for (let k = -100; k < 100; k += 1.7) {
        n += 1;
        if (puddleAt(i, k, 1, 1, p) > 0.5) covered += 1;
      }
    }
    expect(covered / n).toBeGreaterThan(0.01);
    expect(covered / n).toBeLessThan(0.15);
  });

  it('the resolver hears a puddle there once the ground is soaked', () => {
    let wet = 0;
    const surface = createTerrainSurface(world, { wetness: () => wet });
    let spot: [number, number] | null = null;
    for (let x = -60; x <= 60 && !spot; x += 0.5) {
      for (let z = -60; z <= 60 && !spot; z += 0.5) {
        const s = 0.5;
        const dx = (world.terrain.height(x + s, z) - world.terrain.height(x - s, z)) / (2 * s);
        const dz = (world.terrain.height(x, z + s) - world.terrain.height(x, z - s)) / (2 * s);
        if (puddleAt(x, z, 1 / Math.hypot(dx, 1, dz), 1, p) > 0.9) spot = [x, z];
      }
    }
    if (!spot) throw new Error('no puddle on the chowk');
    expect(surface(spot[0], spot[1])).not.toBe('puddle');
    wet = 1;
    expect(surface(spot[0] + 1, spot[1] + 1) && surface(spot[0], spot[1])).toBe('puddle');
  });
});
