import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import type { TerrainChunkData, TerrainGrid } from '@engine/procgen';
import { chunksPerSide } from '@engine/procgen';
import type { SurfaceMap, SurfaceResolver } from './surface-map';

/**
 * Terrain heightfield colliders (ARCHITECTURE §10.2, §12): one Rapier heightfield per chunk that
 * wants one (the inner rings), built from the chunk's LOD-0 heights, so it is the same surface as
 * the LOD-0 mesh (same grid, same cell diagonal). Created straight on the world, registered with
 * a positional surface, removed with the chunk. Internal-edge fixing keeps the character from
 * snagging on triangle edges.
 */
export type TerrainColliders = {
  /** Adds the chunk's collider from `data.colliderHeights` (kept if it already has one). */
  set(data: TerrainChunkData): void;
  remove(cx: number, cz: number): void;
  /** True when the chunk holding (x, z) has its collider. */
  covers(x: number, z: number): boolean;
  readonly count: number;
  dispose(): void;
};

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
  const colliders = new Map<number, Collider>();
  const key = (cx: number, cz: number): number => cz * side + cx;

  const drop = (k: number): void => {
    const collider = colliders.get(k);
    if (!collider) return;
    surfaces.delete(collider.handle);
    removeColliders(world, [collider]);
    colliders.delete(k);
  };

  return {
    set(data) {
      const k = key(data.cx, data.cz);
      if (!data.colliderHeights || colliders.has(k)) return;
      const cells = Math.round(Math.sqrt(data.colliderHeights.length)) - 1;
      const desc = rapier.ColliderDesc.heightfield(
        cells,
        cells,
        data.colliderHeights,
        { x: size, y: 1, z: size },
        rapier.HeightFieldFlags.FIX_INTERNAL_EDGES,
      )
        // Rapier centres a heightfield on its translation.
        .setTranslation(data.originX + size / 2, 0, data.originZ + size / 2)
        .setCollisionGroups(COLLISION.worldStatic);
      const collider = world.createCollider(desc);
      surfaces.set(collider.handle, surface);
      colliders.set(k, collider);
    },
    remove(cx, cz) {
      drop(key(cx, cz));
    },
    covers(x, z) {
      const cx = Math.floor((x + grid.halfExtentM) / size);
      const cz = Math.floor((z + grid.halfExtentM) / size);
      if (cx < 0 || cz < 0 || cx >= side || cz >= side) return false;
      return colliders.has(key(cx, cz));
    },
    get count() {
      return colliders.size;
    },
    dispose() {
      for (const k of [...colliders.keys()]) drop(k);
    },
  };
}
