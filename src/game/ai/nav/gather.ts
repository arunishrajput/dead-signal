import type { NavTuning } from '@content/tuning/nav';
import type { NavBuildConfig, NavTileRect } from '@engine/nav/config';
import { tileInputRect } from '@engine/nav/config';
import type { ShapeSetBuilder } from '@engine/nav/shapes';
import { createShapeSetBuilder } from '@engine/nav/shapes';
import { GROUP_BITS } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive } from '@engine/physics/rapier';
import type { NavGatherer } from './nav-tiles';

/** Adds what isn't a live collider (scatter obstacles, doors' leaves) for a tile's rect. */
export type NavExtras = (rect: NavTileRect, builder: ShapeSetBuilder) => void;

const STATIC = 1 << GROUP_BITS.WORLD_STATIC;
/** A heightfield is taken as unrotated within this (|w| of its rotation). */
const UNROTATED_W = 0.9999;

/**
 * Reads a tile's collision shapes off the live physics world (P13.1): every collider whose AABB
 * meets the tile and its border, within the tuning's height range (parked colliders wait 10 km
 * below), that is on the static world's group, not a sensor, and not on a moving body (doors'
 * leaves, the player, crates, creatures). The AABB query runs when the job starts; the colliders
 * are read a slice at a time (at least one per step), then the extras are added.
 */
export function createColliderGatherer(deps: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly config: NavBuildConfig;
  readonly stream: NavTuning['stream'];
  readonly extras?: NavExtras;
  readonly now?: () => number;
  /** A collider of a kind it can't read (reported once per kind). */
  readonly onSkip?: (kind: string) => void;
}): NavGatherer {
  const { world, rapier, config, stream } = deps;
  const now = deps.now ?? (() => performance.now());
  const T = rapier.ShapeType;
  const skipped = new Set<number>();
  const centre = { x: 0, y: (stream.minY + stream.maxY) / 2, z: 0 };
  const half = { x: 0, y: (stream.maxY - stream.minY) / 2, z: 0 };
  const p = { x: 0, y: 0, z: 0 };

  const read = (c: Collider, out: ShapeSetBuilder): void => {
    if (!isLive(c) || c.isSensor() || !c.isEnabled()) return;
    const body = c.parent();
    if (body && !body.isFixed()) return;
    if (((c.collisionGroups() >>> 16) & STATIC) === 0) return;
    const t = c.translation();
    if (t.y < stream.minY || t.y > stream.maxY) return;
    const type = c.shapeType();
    if (type === T.HeightField) {
      if (Math.abs(c.rotation().w) < UNROTATED_W) {
        if (!skipped.has(-1)) deps.onSkip?.('rotated heightfield');
        skipped.add(-1);
        return;
      }
      const scale = c.heightfieldScale();
      out.heightfield({
        x: t.x,
        y: t.y,
        z: t.z,
        nrows: c.heightfieldNRows(),
        ncols: c.heightfieldNCols(),
        scaleX: scale.x,
        scaleY: scale.y,
        scaleZ: scale.z,
        heights: c.heightfieldHeights(),
      });
      return;
    }
    const q = c.rotation();
    switch (type) {
      case T.Cuboid: {
        const h = c.halfExtents();
        out.box(t.x, t.y, t.z, h.x, h.y, h.z, q.x, q.y, q.z, q.w);
        return;
      }
      case T.Capsule:
        out.round('capsule', t.x, t.y, t.z, c.halfHeight(), c.radius(), q.x, q.y, q.z, q.w);
        return;
      case T.Cylinder:
        out.round('cylinder', t.x, t.y, t.z, c.halfHeight(), c.radius(), q.x, q.y, q.z, q.w);
        return;
      case T.Ball:
        out.ball(t.x, t.y, t.z, c.radius());
        return;
      case T.ConvexPolyhedron: {
        // Its vertices are in the collider's frame.
        const local = c.vertices();
        const points = new Float32Array(local.length);
        for (let i = 0; i < local.length; i += 3) {
          const lx = local[i] ?? 0;
          const ly = local[i + 1] ?? 0;
          const lz = local[i + 2] ?? 0;
          // v' = v + 2w (q × v) + 2 q × (q × v)
          const tx = 2 * (q.y * lz - q.z * ly);
          const ty = 2 * (q.z * lx - q.x * lz);
          const tz = 2 * (q.x * ly - q.y * lx);
          p.x = lx + q.w * tx + (q.y * tz - q.z * ty);
          p.y = ly + q.w * ty + (q.z * tx - q.x * tz);
          p.z = lz + q.w * tz + (q.x * ty - q.y * tx);
          points[i] = t.x + p.x;
          points[i + 1] = t.y + p.y;
          points[i + 2] = t.z + p.z;
        }
        out.hull(points);
        return;
      }
      default:
        if (!skipped.has(type)) deps.onSkip?.(`shape type ${type}`);
        skipped.add(type);
    }
  };

  return (tx, tz) => {
    const rect = tileInputRect(config, tx, tz);
    centre.x = (rect.x0 + rect.x1) / 2;
    centre.z = (rect.z0 + rect.z1) / 2;
    half.x = (rect.x1 - rect.x0) / 2;
    half.z = (rect.z1 - rect.z0) / 2;
    const found: Collider[] = [];
    world.collidersWithAabbIntersectingAabb(centre, half, (c) => {
      found.push(c);
      return true;
    });
    const builder = createShapeSetBuilder();
    let next = 0;
    return {
      step(deadline) {
        // At least one unit per step: a collider, or the extras once they're all read.
        if (next < found.length) {
          do {
            const c = found[next++];
            if (c) read(c, builder);
          } while (next < found.length && now() < deadline);
          if (next < found.length || now() >= deadline) return null;
        }
        deps.extras?.(rect, builder);
        return builder.take();
      },
    };
  };
}
