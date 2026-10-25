import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { SCATTER_STRIDE } from '@engine/procgen';
import type { SurfaceMap } from './surface-map';
import type { TreeChunk } from './tree-renderer';

/** A species' trunk collider at scale 1. */
export type TrunkShape = { readonly radiusM: number; readonly heightM: number };

/**
 * Trunk colliders (P5.3, ARCHITECTURE §12): a capsule round each tree trunk near the player, so
 * the forest blocks the way. Like the terrain's heightfields they are **pooled, never removed
 * during play** (Rapier 0.19.2 corrupts its state on removals, Known Issues): a tree that leaves
 * the radius gives its capsule back to the pool (parked far below the world), and the next tree
 * that comes near takes it with its own size (`setShape`). Only `dispose` removes them.
 */
export type TreeColliders = {
  /** Re-assigns capsules round (x, z) from the trees in `chunks`. */
  update(
    x: number,
    z: number,
    chunks: ReadonlyMap<
      number,
      { readonly x0: number; readonly z0: number; readonly size: number; readonly trees: TreeChunk }
    >,
    density: number,
  ): void;
  readonly count: number;
  readonly pooled: number;
  dispose(): void;
};

const PARK_Y_M = -10_000;
const PARK_SPACING_M = 8;
/** The capsule reaches this far into the ground (slopes). */
const SINK_M = 0.3;

export function createTreeColliders(options: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  readonly shapes: Readonly<Record<string, TrunkShape>>;
  readonly radiusM: number;
  readonly hysteresisM: number;
}): TreeColliders {
  const { world, rapier, surfaces, shapes, radiusM, hysteresisM } = options;
  /** By tree id: chunk key × 2¹⁶ + species index × 2¹² + instance index. */
  const live = new Map<number, Collider>();
  const speciesIds = Object.keys(shapes);
  const parked: Collider[] = [];
  const all: Collider[] = [];
  const park = (collider: Collider): void => {
    collider.setTranslation({ x: all.indexOf(collider) * PARK_SPACING_M, y: PARK_Y_M, z: 0 });
    parked.push(collider);
  };
  const wanted = new Set<number>();
  /** Trees that need a capsule this update: id, position, half-height, radius. */
  const incoming: number[] = [];

  return {
    update(px, pz, chunks, density) {
      wanted.clear();
      incoming.length = 0;
      const keep = radiusM + hysteresisM;
      for (const [key, chunk] of chunks) {
        const dx = Math.max(chunk.x0 - px, 0, px - (chunk.x0 + chunk.size));
        const dz = Math.max(chunk.z0 - pz, 0, pz - (chunk.z0 + chunk.size));
        if (Math.hypot(dx, dz) > keep) continue;
        for (let k = 0; k < speciesIds.length; k++) {
          const species = speciesIds[k] ?? '';
          const shape = shapes[species];
          const list = chunk.trees[species];
          if (!shape || !list) continue;
          for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
            const rank = list[i + 7] ?? 1;
            if (rank >= density) break;
            const x = list[i] ?? 0;
            const z = list[i + 2] ?? 0;
            const d = Math.hypot(x - px, z - pz);
            if (d > keep) continue;
            const id = key * 65_536 + k * 4096 + i / SCATTER_STRIDE;
            const has = live.has(id);
            if (!has && d > radiusM) continue;
            wanted.add(id);
            if (has) continue;
            const radius = shape.radiusM * (list[i + 4] ?? 1);
            const half = Math.max(0.05, (shape.heightM + SINK_M) / 2 - radius);
            const y = (list[i + 1] ?? 0) - SINK_M + half + radius;
            incoming.push(id, x, y, z, half, radius);
          }
        }
      }
      // Park the ones no longer wanted first, so the newcomers can take them.
      for (const [id, collider] of live) {
        if (wanted.has(id)) continue;
        surfaces.delete(collider.handle);
        live.delete(id);
        park(collider);
      }
      for (let n = 0; n < incoming.length; n += 6) {
        const [id = 0, x = 0, y = 0, z = 0, half = 0, radius = 0] = incoming.slice(n, n + 6);
        let collider = parked.pop();
        if (collider) {
          collider.setShape(new rapier.Capsule(half, radius));
          collider.setTranslation({ x, y, z });
        } else {
          collider = world.createCollider(
            rapier.ColliderDesc.capsule(half, radius)
              .setTranslation(x, y, z)
              .setCollisionGroups(COLLISION.worldStatic),
          );
          all.push(collider);
        }
        surfaces.set(collider.handle, 'wood');
        live.set(id, collider);
      }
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
