// Scatter colliders in a headless Rapier world (the 0.19.2 build @react-three/rapier uses):
// trunks, logs and boulders near the player, pooled and parked rather than removed.
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { SCATTER_STRIDE } from '@engine/procgen';
import { beforeAll, describe, expect, it } from 'vitest';
import { createScatterColliders } from './scatter-colliders';
import { createSurfaceMap } from './surface-map';

beforeAll(async () => {
  await RAPIER.init();
});

/** Trees along +x every 10 m from x = 0, on flat ground at y = 2, scale 1. */
function row(count: number): Float32Array {
  const data = new Float32Array(count * SCATTER_STRIDE);
  for (let i = 0; i < count; i++)
    data.set([i * 10, 2, 0, 0, 1, 0, 0, i / count], i * SCATTER_STRIDE);
  return data;
}

function setup() {
  const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 }) as unknown as PhysicsWorld;
  const surfaces = createSurfaceMap();
  const colliders = createScatterColliders({
    world: physics,
    rapier: RAPIER as unknown as RapierModule,
    surfaces,
    shapes: { pine: { kind: 'upright', radiusM: 0.4, heightM: 4, surface: 'wood' } },
    radiusM: 25,
    hysteresisM: 5,
  });
  const chunks = new Map([[7, { x0: -50, z0: -50, size: 500, instances: { pine: row(30) } }]]);
  return { physics, surfaces, colliders, chunks };
}

describe('scatter colliders', () => {
  it('stands a capsule round each trunk within the radius, solid to a ray from the side', () => {
    const { physics, surfaces, colliders, chunks } = setup();
    colliders.update(0, 0, chunks, 1);
    // Trees at 0, 10 and 20 m.
    expect(colliders.count).toBe(3);
    physics.step();
    const ray = new RAPIER.Ray({ x: 10, y: 3, z: -5 }, { x: 0, y: 0, z: 1 });
    const hit = physics.castRay(ray, 10, true);
    expect(hit?.timeOfImpact).toBeCloseTo(5 - 0.4, 3);
    expect(surfaces.get(hit?.collider.handle ?? null, 10, 0)).toBe('wood');
  });

  it('parks capsules that leave the radius (plus hysteresis) and reuses them', () => {
    const { physics, colliders, chunks } = setup();
    colliders.update(0, 0, chunks, 1);
    expect(colliders.count).toBe(3);
    // 4 m on: the tree at 30 m is 26 m away (outside 25), the one at 0 still within 25 + 5.
    colliders.update(4, 0, chunks, 1);
    expect(colliders.count).toBe(3);
    // Far along the row: three different trees, no new colliders.
    colliders.update(150, 0, chunks, 1);
    expect(colliders.count).toBe(5);
    expect(colliders.pooled).toBe(5);
    colliders.update(1000, 0, chunks, 1);
    expect(colliders.count).toBe(0);
    expect(colliders.pooled).toBe(5);
    colliders.update(0, 0, chunks, 1);
    expect(colliders.count).toBe(3);
    expect(colliders.pooled).toBe(5);
    physics.step();
    colliders.dispose();
    expect(physics.colliders.len()).toBe(0);
  });

  it('skips trees a lower density hides', () => {
    const { colliders, chunks } = setup();
    // Ranks are i / 30: density 0.05 keeps trees 0 and 1.
    colliders.update(0, 0, chunks, 0.05);
    expect(colliders.count).toBe(2);
  });

  it('lays a log’s capsule along its yaw and puts a boulder’s ball on the ground', () => {
    const physics = new RAPIER.World({ x: 0, y: -9.81, z: 0 }) as unknown as PhysicsWorld;
    const colliders = createScatterColliders({
      world: physics,
      rapier: RAPIER as unknown as RapierModule,
      surfaces: createSurfaceMap(),
      shapes: {
        log: { kind: 'lying', radiusM: 0.2, lengthM: 3, surface: 'wood' },
        boulder: { kind: 'ball', radiusM: 0.7, liftM: 0.4, surface: 'stone' },
      },
      radiusM: 25,
      hysteresisM: 5,
    });
    // A log at the origin turned 90° (its x axis onto −z), a boulder at (10, 0, 0).
    const log = new Float32Array([0, 0, 0, Math.PI / 2, 1, 0, 0, 0]);
    const boulder = new Float32Array([10, 0, 0, 0, 2, 0, 0, 0]);
    colliders.update(
      0,
      0,
      new Map([[1, { x0: -32, z0: -32, size: 64, instances: { log, boulder } }]]),
      1,
    );
    physics.step();
    const hit = (ox: number, oz: number, dx: number, dz: number) =>
      physics.castRay(new RAPIER.Ray({ x: ox, y: 0.2, z: oz }, { x: dx, y: 0, z: dz }), 20, true)
        ?.timeOfImpact ?? null;
    // Along z the log is 3 m long: a ray along x at z = 1.2 still hits it, at z = 1.8 it doesn't.
    expect(hit(-5, 1.2, 1, 0)).toBeCloseTo(5 - 0.2, 2);
    expect(hit(-5, 1.8, 1, 0)).toBeNull();
    // The boulder (scale 2): radius 1.4, centre 0.8 up.
    expect(hit(10, -5, 0, 1)).toBeCloseTo(5 - Math.sqrt(1.4 ** 2 - 0.6 ** 2), 2);
    colliders.dispose();
  });
});
