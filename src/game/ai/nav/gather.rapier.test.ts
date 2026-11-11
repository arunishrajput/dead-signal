// The tile gatherer over a headless Rapier world (the same 0.19.2 build @react-three/rapier uses):
// which colliders it reads, and that a heightfield read off Rapier triangulates to Rapier's own
// surface.
import { NAV_TUNING } from '@content/tuning/nav';
import RAPIER from '@dimforge/rapier3d-compat';
import type { NavShapeSet } from '@engine/nav/shapes';
import { BALL_STRIDE, BOX_STRIDE, ROUND_STRIDE } from '@engine/nav/shapes';
import { triangulateShapes } from '@engine/nav/triangulate';
import { COLLISION } from '@engine/physics/groups';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { beforeAll, describe, expect, it } from 'vitest';
import { createColliderGatherer } from './gather';
import { gridOfLevel, navBuildConfig } from './nav-config';

beforeAll(async () => {
  await RAPIER.init();
});

const CONFIG = navBuildConfig(NAV_TUNING, gridOfLevel(NAV_TUNING));
// Tile (16, 16): x and z from 0 to 64.

function gatherAll(world: InstanceType<typeof RAPIER.World>, extras?: () => void): NavShapeSet {
  const gather = createColliderGatherer({
    world: world as unknown as PhysicsWorld,
    rapier: RAPIER as unknown as RapierModule,
    config: CONFIG,
    stream: NAV_TUNING.stream,
    extras,
  });
  const job = gather(16, 16);
  for (let i = 0; i < 1000; i++) {
    const shapes = job.step(Number.NEGATIVE_INFINITY);
    if (shapes) return shapes;
  }
  throw new Error('the gather never finished');
}

describe('createColliderGatherer', () => {
  it('reads the static world’s shapes and skips sensors, moving bodies, other groups and parked ones', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const D = RAPIER.ColliderDesc;
    const s = Math.sin(Math.PI / 8);
    const c = Math.cos(Math.PI / 8);
    world.createCollider(
      D.cuboid(1, 2, 3)
        .setTranslation(10, 2, 10)
        .setRotation({ x: 0, y: s, z: 0, w: c })
        .setCollisionGroups(COLLISION.worldStatic),
    );
    world.createCollider(
      D.capsule(1, 0.3).setTranslation(20, 1.3, 20).setCollisionGroups(COLLISION.worldStatic),
    );
    world.createCollider(
      D.cylinder(0.5, 0.4).setTranslation(30, 0.5, 30).setCollisionGroups(COLLISION.worldStatic),
    );
    world.createCollider(
      D.ball(0.7).setTranslation(40, 0.5, 40).setCollisionGroups(COLLISION.worldStatic),
    );
    const hull = D.convexHull(
      new Float32Array([0, 0, 0, 2, 0, 0, 0, 0, 3, 2, 0, 3, 0, 1, 3, 2, 1, 3]),
    );
    if (!hull) throw new Error('hull');
    world.createCollider(hull.setTranslation(50, 0, 50).setCollisionGroups(COLLISION.worldStatic));
    // On a fixed body: read. Kinematic (a door's leaf, the player) and dynamic (a crate): not.
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(5, 0, 5));
    world.createCollider(D.cuboid(0.5, 0.5, 0.5).setCollisionGroups(COLLISION.worldStatic), fixed);
    const kinematic = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(6, 0, 6),
    );
    world.createCollider(
      D.cuboid(0.5, 1, 0.05).setCollisionGroups(COLLISION.worldStatic),
      kinematic,
    );
    const dynamic = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(7, 1, 7));
    world.createCollider(
      D.cuboid(0.25, 0.25, 0.25).setCollisionGroups(COLLISION.worldDynamic),
      dynamic,
    );
    // A trigger volume, a sensor, and a parked POI box 10 km down.
    world.createCollider(
      D.cuboid(2, 2, 2).setTranslation(8, 1, 8).setCollisionGroups(COLLISION.trigger),
    );
    world.createCollider(
      D.cuboid(2, 2, 2)
        .setTranslation(9, 1, 9)
        .setSensor(true)
        .setCollisionGroups(COLLISION.worldStatic),
    );
    world.createCollider(
      D.cuboid(2, 2, 2).setTranslation(12, -9_999, 12).setCollisionGroups(COLLISION.worldStatic),
    );
    // Outside the tile and its border.
    world.createCollider(
      D.cuboid(1, 1, 1).setTranslation(90, 0, 10).setCollisionGroups(COLLISION.worldStatic),
    );

    // Rapier's AABB query sees colliders only after a step.
    expect(gatherAll(world).boxes.length).toBe(0);
    world.step();
    let extras = 0;
    const set = gatherAll(world, () => {
      extras++;
    });
    expect(extras).toBe(1);
    expect(set.boxes.length / BOX_STRIDE).toBe(2);
    expect(Array.from(set.boxes.slice(0, 10)).map((v) => +v.toFixed(4))).toEqual(
      [10, 2, 10, 1, 2, 3, 0, s, 0, c].map((v) => +v.toFixed(4)),
    );
    expect(Array.from(set.boxes.slice(10, 13))).toEqual([5, 0, 5]);
    expect(set.capsules.length / ROUND_STRIDE).toBe(1);
    expect(Array.from(set.capsules.slice(0, 5)).map((v) => +v.toFixed(4))).toEqual([
      20, 1.3, 20, 1, 0.3,
    ]);
    expect(set.cylinders.length / ROUND_STRIDE).toBe(1);
    expect(set.balls.length / BALL_STRIDE).toBe(1);
    expect(set.hulls).toHaveLength(1);
    // The hull's points in world space.
    expect(set.hulls[0]?.[0]).toBeCloseTo(50, 4);
  });

  it('reads a heightfield that triangulates to Rapier’s own surface', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const nrows = 16;
    const ncols = 12;
    const heights = new Float32Array((nrows + 1) * (ncols + 1));
    for (let i = 0; i < heights.length; i++) heights[i] = Math.sin(i * 1.7) * 2 + Math.cos(i * 0.3);
    world.createCollider(
      RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, { x: 24, y: 0.5, z: 32 })
        .setTranslation(30, 1, 30)
        .setCollisionGroups(COLLISION.worldStatic),
    );
    world.step();
    const set = gatherAll(world);
    expect(set.heightfields).toHaveLength(1);
    const tris = triangulateShapes(set, null, 8);
    const at = (k: number) => [
      tris.positions[k * 3] ?? 0,
      tris.positions[k * 3 + 1] ?? 0,
      tris.positions[k * 3 + 2] ?? 0,
    ];
    /** Our surface's height at (x, z): the triangle under it, interpolated. */
    const ours = (x: number, z: number): number | null => {
      for (let i = 0; i < tris.indices.length; i += 3) {
        const [ax = 0, ay = 0, az = 0] = at(tris.indices[i] ?? 0);
        const [bx = 0, by = 0, bz = 0] = at(tris.indices[i + 1] ?? 0);
        const [cx = 0, cy = 0, cz = 0] = at(tris.indices[i + 2] ?? 0);
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const w = 1 - u - v;
        if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return u * ay + v * by + w * cy;
      }
      return null;
    };
    const ray = new RAPIER.Ray({ x: 0, y: 50, z: 0 }, { x: 0, y: -1, z: 0 });
    let checked = 0;
    for (let k = 0; k < 200; k++) {
      const x = 18.5 + ((k * 7.31) % 23);
      const z = 14.5 + ((k * 3.77) % 31);
      ray.origin = { x, y: 50, z };
      const hit = world.castRay(ray, 100, true);
      const mine = ours(x, z);
      if (!hit || mine === null) continue;
      expect(mine).toBeCloseTo(50 - hit.timeOfImpact, 3);
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  });
});
