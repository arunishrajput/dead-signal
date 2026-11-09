// Terrain heightfield colliders in a headless Rapier world (the same 0.19.2 build
// @react-three/rapier uses): the collider must be the LOD-0 mesh's surface exactly.
import { KALAGHAT } from '@content/world/layout';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive } from '@engine/physics/rapier';
import { generateTerrainChunk } from '@engine/procgen';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSurfaceMap } from './surface-map';
import { createTerrainColliders } from './terrain-colliders';
import { createTerrainSurface } from './terrain-surface';
import { createOpenWorld } from './world-level';

beforeAll(async () => {
  await RAPIER.init();
});

const world = createOpenWorld(KALAGHAT);

function setup() {
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 }) as unknown as PhysicsWorld;
  const surfaces = createSurfaceMap();
  const colliders = createTerrainColliders({
    world: physics,
    rapier: RAPIER as unknown as RapierModule,
    grid: world.grid,
    surfaces,
    surface: createTerrainSurface(world),
  });
  const ray = new RAPIER.Ray({ x: 0, y: 500, z: 0 }, { x: 0, y: -1, z: 0 });
  const castDown = (x: number, z: number) => {
    ray.origin = { x, y: 500, z };
    const hit = physics.castRay(ray, 1000, true);
    return hit ? { y: 500 - hit.timeOfImpact, handle: hit.collider.handle } : null;
  };
  return { physics, surfaces, colliders, castDown };
}

describe('terrain colliders', () => {
  it('match the LOD-0 mesh at every vertex and along each cell’s diagonal', () => {
    const { physics, colliders, castDown } = setup();
    // A rough chunk on the ridge face.
    const data = generateTerrainChunk(world.terrain, world.grid, {
      cx: 16,
      cz: 24,
      lod: 0,
      collider: true,
    });
    colliders.set(data);
    physics.step();
    const n = data.side;
    const vertexY = (i: number, j: number): number => data.positions[(i + j * n) * 3 + 1] ?? 0;
    const step = world.grid.chunkSizeM / (n - 1);
    for (let j = 1; j < n - 1; j += 7) {
      for (let i = 1; i < n - 1; i += 5) {
        const x = data.originX + i * step;
        const z = data.originZ + j * step;
        expect(castDown(x, z)?.y, `vertex ${i},${j}`).toBeCloseTo(vertexY(i, j), 3);
        // The cell's centre lies on its +x / +z diagonal: the mean of those two corners.
        const centre = (vertexY(i + 1, j) + vertexY(i, j + 1)) / 2;
        expect(castDown(x + step / 2, z + step / 2)?.y, `centre ${i},${j}`).toBeCloseTo(centre, 3);
      }
    }
  });

  it('tracks which chunks have ground, keeps a chunk’s collider and removes it with the chunk', () => {
    const { physics, colliders, castDown } = setup();
    const data = generateTerrainChunk(world.terrain, world.grid, {
      cx: 16,
      cz: 16,
      lod: 0,
      collider: true,
    });
    expect(colliders.covers(10, 10)).toBe(false);
    colliders.set(data);
    colliders.set(
      generateTerrainChunk(world.terrain, world.grid, { cx: 16, cz: 16, lod: 1, collider: true }),
    );
    colliders.set({ ...data, cx: 17, colliderHeights: null });
    expect(colliders.count).toBe(1);
    expect(colliders.covers(10, 10)).toBe(true);
    expect(colliders.covers(70, 10)).toBe(false);
    physics.step();
    expect(castDown(10, 10)).not.toBeNull();
    colliders.remove(16, 16);
    physics.step();
    expect(colliders.count).toBe(0);
    expect(castDown(10, 10)).toBeNull();
  });

  it('parks a dropped collider and reuses it for the next chunk (never removed in play)', () => {
    const { physics, colliders, castDown } = setup();
    const chunk = (cx: number, cz: number) =>
      generateTerrainChunk(world.terrain, world.grid, { cx, cz, lod: 0, collider: true });
    colliders.set(chunk(16, 16));
    colliders.remove(16, 16);
    colliders.set(chunk(18, 16));
    physics.step();
    expect(colliders.pooled).toBe(1);
    expect(colliders.count).toBe(1);
    expect(physics.colliders.len()).toBe(1);
    // Chunk (18, 16) spans x 128–192: the reused collider has its heights, chunk (16, 16) none.
    expect(castDown(150, 10)?.y).toBeCloseTo(world.terrain.height(150, 10), 1);
    expect(castDown(10, 10)).toBeNull();
    colliders.set(chunk(16, 16));
    expect(colliders.pooled).toBe(2);
  });

  it('unloads and disposes quietly after its world was freed (a scene going away)', () => {
    const { physics, colliders } = setup();
    colliders.set(
      generateTerrainChunk(world.terrain, world.grid, { cx: 16, cz: 16, lod: 0, collider: true }),
    );
    const collider = physics.getCollider(0);
    expect(collider && isLive(collider)).toBe(true);
    // @react-three/rapier frees the world before its children's effects clean up (P12.7).
    (physics as unknown as { free(): void }).free();
    expect(collider && isLive(collider)).toBe(false);
    expect(() => colliders.remove(16, 16)).not.toThrow();
    expect(() => colliders.dispose()).not.toThrow();
  });

  it('registers a positional surface for footsteps', () => {
    const { physics, surfaces, colliders, castDown } = setup();
    colliders.set(
      generateTerrainChunk(world.terrain, world.grid, { cx: 16, cz: 16, lod: 0, collider: true }),
    );
    physics.step();
    const hit = castDown(1, 1);
    expect(surfaces.get(hit?.handle ?? null, 1, 1)).toBe('gravel');
    colliders.dispose();
    expect(surfaces.get(hit?.handle ?? null, 1, 1)).toBe('stone');
  });
});
