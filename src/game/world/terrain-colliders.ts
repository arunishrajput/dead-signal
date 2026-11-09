import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive, removeColliders } from '@engine/physics/rapier';
import type { TerrainChunkData, TerrainGrid } from '@engine/procgen';
import { chunksPerSide } from '@engine/procgen';
import type { SurfaceMap, SurfaceResolver } from './surface-map';

/**
 * Terrain heightfield colliders (ARCHITECTURE §10.2, §12): one Rapier heightfield per chunk that
 * wants one (the inner rings), built from the chunk's LOD-0 heights, so it is the same surface as
 * the LOD-0 mesh (same grid, same cell diagonal). Internal-edge fixing keeps the character from
 * snagging on triangle edges.
 *
 * Colliders are **pooled, never removed during play**: Rapier 0.19.2 corrupts its state when
 * colliders are removed while the world runs (`physics.step` then panics with "unreachable" or
 * overflows the stack; bisected in P4.7, the hold test in `terrain.spec.ts` hit it about half the
 * time under load). A dropped chunk's collider is parked far below the world, out of everyone's
 * way, and the next chunk that needs one takes it back with its own heightfield (`setShape`).
 * Only `dispose` removes them.
 */
export type TerrainColliders = {
  /** Adds the chunk's collider from `data.colliderHeights` (kept if it already has one). */
  set(data: TerrainChunkData): void;
  remove(cx: number, cz: number): void;
  /** True when the chunk holding (x, z) has its collider. */
  covers(x: number, z: number): boolean;
  /** Colliders in use (excluding parked ones). */
  readonly count: number;
  /** Colliders ever created (in use + parked): the pool's size. */
  readonly pooled: number;
  dispose(): void;
};

/** Where parked colliders wait: far below the world, one slot each so they don't overlap. */
const PARK_Y_M = -10_000;
const PARK_SPACING_M = 128;

export function createTerrainColliders(options: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly grid: TerrainGrid;
  readonly surfaces: SurfaceMap;
  readonly surface: SurfaceResolver;
}): TerrainColliders {
  const { world, rapier, grid, surfaces, surface } = options;
  const side = chunksPerSide(grid);
  const size = grid.chunkSizeM;
  const live = new Map<number, Collider>();
  const parked: Collider[] = [];
  const all: Collider[] = [];
  const key = (cx: number, cz: number): number => cz * side + cx;
  const scale = { x: size, y: 1, z: size };

  const park = (collider: Collider): void => {
    // A chunk unloaded as the scene goes away, after its world was freed: nothing to park.
    if (!isLive(collider)) return;
    const slot = all.indexOf(collider);
    collider.setTranslation({ x: slot * PARK_SPACING_M, y: PARK_Y_M, z: 0 });
    parked.push(collider);
  };

  const drop = (k: number): void => {
    const collider = live.get(k);
    if (!collider) return;
    surfaces.delete(collider.handle);
    live.delete(k);
    park(collider);
  };

  return {
    set(data) {
      const k = key(data.cx, data.cz);
      const heights = data.colliderHeights;
      if (!heights || live.has(k)) return;
      const cells = Math.round(Math.sqrt(heights.length)) - 1;
      const flags = rapier.HeightFieldFlags.FIX_INTERNAL_EDGES;
      // Rapier centres a heightfield on its translation.
      const centre = { x: data.originX + size / 2, y: 0, z: data.originZ + size / 2 };
      let collider = parked.pop();
      if (collider) {
        collider.setShape(new rapier.Heightfield(cells, cells, heights, scale, flags));
        collider.setTranslation(centre);
      } else {
        collider = world.createCollider(
          rapier.ColliderDesc.heightfield(cells, cells, heights, scale, flags)
            .setTranslation(centre.x, centre.y, centre.z)
            .setCollisionGroups(COLLISION.worldStatic),
        );
        all.push(collider);
      }
      surfaces.set(collider.handle, surface);
      live.set(k, collider);
    },
    remove(cx, cz) {
      drop(key(cx, cz));
    },
    covers(x, z) {
      const cx = Math.floor((x + grid.halfExtentM) / size);
      const cz = Math.floor((z + grid.halfExtentM) / size);
      if (cx < 0 || cz < 0 || cx >= side || cz >= side) return false;
      return live.has(key(cx, cz));
    },
    get count() {
      return live.size;
    },
    get pooled() {
      return all.length;
    },
    dispose() {
      for (const collider of live.values()) surfaces.delete(collider.handle);
      removeColliders(world, all);
      live.clear();
      parked.length = 0;
      all.length = 0;
    },
  };
}
