// A POI's colliders in a headless Rapier world (the same 0.19.2 build @react-three/rapier uses):
// created from a real build of the test prefab, parked below the world and put back, never
// removed until dispose.
import { TEST_PREFAB } from '@content/pois/test-prefab';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import { buildPoi, disposePoiBuild } from '@game/buildings/prefab-builder';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPoiColliders } from './poi-colliders';
import { createSurfaceMap } from './surface-map';

let build: PoiBuild;

beforeAll(async () => {
  await RAPIER.init();
  const job = buildPoi(TEST_PREFAB, { x: -420, y: 37.5, z: 150, yawDeg: 0 });
  for (;;) {
    const r = job.next();
    if (r.done) {
      build = r.value;
      break;
    }
  }
});

afterAll(() => disposePoiBuild(build));

const DROP_M = 10_000;

function setup() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }) as unknown as PhysicsWorld;
  const surfaces = createSurfaceMap();
  const colliders = createPoiColliders({
    world,
    rapier: RAPIER as unknown as RapierModule,
    surfaces,
    boxes: build.colliders,
    parkDropM: DROP_M,
  });
  const ray = new RAPIER.Ray({ x: 0, y: 500, z: 0 }, { x: 0, y: -1, z: 0 });
  const castDown = (x: number, z: number) => {
    ray.origin = { x, y: 500, z };
    const hit = world.castRay(ray, 1000, true);
    return hit
      ? {
          y: 500 - hit.timeOfImpact,
          handle: hit.collider.handle,
          surface: surfaces.get(hit.collider.handle, x, z),
        }
      : null;
  };
  const count = () => (world as unknown as RAPIER.World).colliders.len();
  return { world, colliders, castDown, count };
}

/** The middle of the house's ground-floor room, and its floor's top. */
function groundRoom() {
  const room = build.rooms.find((r) => r.id.endsWith('room:house-0'));
  if (!room) throw new Error('no ground-floor room');
  return {
    x: (room.min[0] + room.max[0]) / 2,
    z: (room.min[2] + room.max[2]) / 2,
    // The partition runs through the middle: step off it.
    xOff: room.min[0] + 1,
    floorY: room.min[1],
    ceilingY: room.max[1],
  };
}

describe('POI colliders', () => {
  it('creates a cuboid per box on first activation, with surfaces', () => {
    const { world, colliders, castDown, count } = setup();
    expect(colliders.state).toBe('none');
    expect(count()).toBe(0);
    colliders.activate();
    world.step();
    expect(colliders.state).toBe('active');
    expect(colliders.active).toBe(build.colliders.length);
    expect(count()).toBe(build.colliders.length);
    // A ray down in the house's ground-floor room passes the roof and the upper floor: from below
    // the upper slab it lands on the ground floor's slab.
    const room = groundRoom();
    const top = castDown(room.xOff, room.z);
    expect(top?.y).toBeGreaterThan(room.ceilingY);
    expect(top && colliders.owns(top.handle)).toBe(true);
    colliders.dispose();
  });

  it('parks below the world and comes back, never removing a collider', () => {
    const { world, colliders, castDown, count } = setup();
    const room = groundRoom();
    colliders.activate();
    world.step();
    const before = castDown(room.xOff, room.z);
    expect(before).not.toBeNull();
    colliders.park();
    world.step();
    expect(colliders.state).toBe('parked');
    expect(colliders.active).toBe(0);
    expect(colliders.parked).toBe(build.colliders.length);
    expect(count()).toBe(build.colliders.length);
    expect(castDown(room.xOff, room.z)).toBeNull();
    colliders.activate();
    world.step();
    expect(colliders.state).toBe('active');
    expect(count()).toBe(build.colliders.length);
    const after = castDown(room.xOff, room.z);
    expect(after?.y).toBeCloseTo(before?.y ?? 0, 5);
    expect(after?.handle).toBe(before?.handle);
    // Many round trips while the world steps: stable, nothing removed.
    for (let i = 0; i < 20; i++) {
      colliders.park();
      world.step();
      colliders.activate();
      world.step();
    }
    expect(count()).toBe(build.colliders.length);
    expect(castDown(room.xOff, room.z)?.y).toBeCloseTo(before?.y ?? 0, 5);
    colliders.dispose();
    expect(count()).toBe(0);
  });

  it('has a floor under every room, at the floor’s height', () => {
    const { world, colliders } = setup();
    colliders.activate();
    world.step();
    const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    for (const room of build.rooms) {
      // From just under the ceiling, 1 m in from the room's −x/−z corner (clear of partitions).
      ray.origin = { x: room.min[0] + 1, y: room.max[1] - 0.05, z: room.min[2] + 1 };
      const hit = (world as unknown as RAPIER.World).castRay(ray, 10, true);
      expect(hit, room.id).not.toBeNull();
      const y = room.max[1] - 0.05 - (hit?.timeOfImpact ?? 0);
      expect(y, room.id).toBeCloseTo(room.min[1], 2);
    }
    colliders.dispose();
  });

  it('does nothing when parked before activation or activated twice', () => {
    const { colliders, count } = setup();
    colliders.park();
    expect(colliders.state).toBe('none');
    colliders.activate();
    colliders.activate();
    expect(count()).toBe(build.colliders.length);
    colliders.dispose();
  });
});
