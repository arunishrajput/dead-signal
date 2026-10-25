// Trunk colliders in a headless Rapier world (the 0.19.2 build @react-three/rapier uses): capsules
// round the trees near the player, pooled and parked rather than removed.
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { SCATTER_STRIDE } from '@engine/procgen';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSurfaceMap } from './surface-map';
import { createTreeColliders } from './tree-colliders';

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
  const colliders = createTreeColliders({
    world: physics,
    rapier: RAPIER as unknown as RapierModule,
    surfaces,
    shapes: { pine: { radiusM: 0.4, heightM: 4 } },
    radiusM: 25,
    hysteresisM: 5,
  });
  const chunks = new Map([[7, { x0: -50, z0: -50, size: 500, trees: { pine: row(30) } }]]);
  return { physics, surfaces, colliders, chunks };
}

describe('tree colliders', () => {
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
});
