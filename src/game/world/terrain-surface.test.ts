import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { createSurfaceMap } from './surface-map';
import { createTerrainSurface } from './terrain-surface';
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
