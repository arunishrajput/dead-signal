import type { PropCollider } from '@content/tuning/undergrowth';
import type { SurfaceId } from '@content/world/surfaces';
import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive, removeColliders } from '@engine/physics/rapier';
import { SCATTER_STRIDE } from '@engine/procgen';
import type { SurfaceMap } from './surface-map';

/** Scatter instances per variant id (`engine/procgen/scatter.ts`), for one chunk. */
export type ScatterChunk = Readonly<Record<string, Float32Array>>;

/** A chunk's instances with its square (for distance tests). */
export type ScatterChunkEntry = {
  readonly x0: number;
  readonly z0: number;
  readonly size: number;
  readonly instances: ScatterChunk;
};

/** A variant's collider at scale 1, with the model's centre off its root (local x, z). */
export type ScatterShape = PropCollider & {
  readonly offset?: readonly [number, number];
  /** Multiplies the scatter's scale (a prop's base scale). */
  readonly scaleBy?: number;
  readonly surface: SurfaceId;
};

/**
 * Colliders for scattered things near the player (P5.3, P5.4, ARCHITECTURE §12): capsules round
 * tree trunks and stumps, lying capsules along logs, balls in boulders. Like the terrain's
 * heightfields they are **pooled, never removed during play** (Rapier 0.19.2 corrupts its state
 * on removals, Known Issues): an instance that leaves the radius gives its collider back to the
 * pool (parked far below the world), and the next one that comes near takes it with its own shape
 * (`setShape`). Only `dispose` removes them.
 */
export type ScatterColliders = {
  /** Re-assigns colliders round (x, z) from the instances in `chunks`. */
  update(
    x: number,
    z: number,
    chunks: ReadonlyMap<number, ScatterChunkEntry>,
    density: number,
  ): void;
  readonly count: number;
  readonly pooled: number;
  dispose(): void;
};

const PARK_Y_M = -10_000;
const PARK_SPACING_M = 8;
/** Upright capsules reach this far into the ground (slopes). */
const SINK_M = 0.3;

export function createScatterColliders(options: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  readonly shapes: Readonly<Record<string, ScatterShape>>;
  readonly radiusM: number;
  readonly hysteresisM: number;
}): ScatterColliders {
  const { world, rapier, surfaces, shapes, radiusM, hysteresisM } = options;
  /** By instance id: chunk key × 2¹⁶ + variant index × 2¹² + instance index. */
  const live = new Map<number, Collider>();
  const variants = Object.keys(shapes);
  const parked: Collider[] = [];
  const all: Collider[] = [];
  const park = (collider: Collider): void => {
    // A chunk unloaded as the scene goes away, after its world was freed: nothing to park.
    if (!isLive(collider)) return;
    collider.setTranslation({ x: all.indexOf(collider) * PARK_SPACING_M, y: PARK_Y_M, z: 0 });
    collider.setRotation({ x: 0, y: 0, z: 0, w: 1 });
    parked.push(collider);
  };
  const wanted = new Set<number>();
  /** Instances that need a collider this update: id, variant index, instance offset, chunk. */
  const incoming: { id: number; shape: ScatterShape; list: Float32Array; i: number }[] = [];

  const place = (shape: ScatterShape, list: Float32Array, i: number) => {
    const s = (list[i + 4] ?? 1) * (shape.scaleBy ?? 1);
    const yaw = list[i + 3] ?? 0;
    // The model's centre: its local offset turned by the yaw (three's makeRotationY).
    const [ox = 0, oz = 0] = shape.offset ?? [];
    const x = (list[i] ?? 0) + (ox * Math.cos(yaw) + oz * Math.sin(yaw)) * s;
    const z = (list[i + 2] ?? 0) + (oz * Math.cos(yaw) - ox * Math.sin(yaw)) * s;
    const ground = list[i + 1] ?? 0;
    if (shape.kind === 'ball') {
      return {
        shape: new rapier.Ball(shape.radiusM * s),
        at: { x, y: ground + shape.liftM * s, z },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      };
    }
    const radius = shape.radiusM * s;
    if (shape.kind === 'upright') {
      const half = Math.max(0.05, (shape.heightM * s + SINK_M) / 2 - radius);
      return {
        shape: new rapier.Capsule(half, radius),
        at: { x, y: ground - SINK_M + half + radius, z },
        rotation: { x: 0, y: 0, z: 0, w: 1 },
      };
    }
    // Lying along the model's x axis: turn the capsule's y axis onto x (−90° about z), then yaw.
    const half = Math.max(0.05, (shape.lengthM * s) / 2 - radius);
    const qz = { x: 0, y: 0, z: -Math.SQRT1_2, w: Math.SQRT1_2 };
    const cy = Math.cos(yaw / 2);
    const sy = Math.sin(yaw / 2);
    // q = yaw(y) · qz
    const rotation = {
      x: cy * qz.x + sy * qz.z,
      y: sy * qz.w,
      z: cy * qz.z - sy * qz.x,
      w: cy * qz.w,
    };
    return { shape: new rapier.Capsule(half, radius), at: { x, y: ground + radius, z }, rotation };
  };

  return {
    update(px, pz, chunks, density) {
      wanted.clear();
      incoming.length = 0;
      const keep = radiusM + hysteresisM;
      for (const [key, chunk] of chunks) {
        const dx = Math.max(chunk.x0 - px, 0, px - (chunk.x0 + chunk.size));
        const dz = Math.max(chunk.z0 - pz, 0, pz - (chunk.z0 + chunk.size));
        if (Math.hypot(dx, dz) > keep) continue;
        for (let k = 0; k < variants.length; k++) {
          const variant = variants[k] ?? '';
          const shape = shapes[variant];
          const list = chunk.instances[variant];
          if (!shape || !list) continue;
          for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
            const rank = list[i + 7] ?? 1;
            if (rank >= density) break;
            const d = Math.hypot((list[i] ?? 0) - px, (list[i + 2] ?? 0) - pz);
            if (d > keep) continue;
            const id = key * 65_536 + k * 4096 + i / SCATTER_STRIDE;
            const has = live.has(id);
            if (!has && d > radiusM) continue;
            wanted.add(id);
            if (!has) incoming.push({ id, shape, list, i });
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
      for (const { id, shape, list, i } of incoming) {
        const p = place(shape, list, i);
        let collider = parked.pop();
        if (collider) {
          collider.setShape(p.shape);
          collider.setTranslation(p.at);
          collider.setRotation(p.rotation);
        } else {
          collider = world.createCollider(
            new rapier.ColliderDesc(p.shape)
              .setTranslation(p.at.x, p.at.y, p.at.z)
              .setRotation(p.rotation)
              .setCollisionGroups(COLLISION.worldStatic),
          );
          all.push(collider);
        }
        surfaces.set(collider.handle, shape.surface);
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
