// Doors in a headless Rapier world (the same 0.19.2 build @react-three/rapier uses): the test
// prefab's doors on kinematic bodies beside its static colliders, the player's real KCC walking
// into them, through them and standing in their way.
import { TEST_PREFAB } from '@content/pois/test-prefab';
import { DOOR_TUNING } from '@content/tuning/doors';
import { PLAYER_TUNING } from '@content/tuning/player';
import RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import { buildPoi, disposePoiBuild } from '@game/buildings/prefab-builder';
import { createGameEvents } from '@game/events';
import { createInteractableRegistry } from '@game/interaction/registry';
import { createPlayerBody } from '@game/player/body';
import { Material, Vector3 } from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DoorInfo } from './door-system';
import { createDoorRegistry } from './door-system';
import { createPoiColliders } from './poi-colliders';
import { createSurfaceMap } from './surface-map';

let build: PoiBuild;
const DT = 1 / 60;
const DROP_M = 10_000;
const POI = TEST_PREFAB.poi;

beforeAll(async () => {
  await RAPIER.init();
  const job = buildPoi(TEST_PREFAB, { x: 0, y: 0, z: 0, yawDeg: 0 });
  for (;;) {
    const r = job.next();
    if (r.done) {
      build = r.value;
      break;
    }
  }
});

afterAll(() => disposePoiBuild(build));

function setup() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }) as unknown as PhysicsWorld;
  const rapier = RAPIER as unknown as RapierModule;
  const surfaces = createSurfaceMap();
  const events = createGameEvents();
  const heard: string[] = [];
  const noises: { radius: number; source: string }[] = [];
  for (const type of ['door:opened', 'door:closed', 'door:slammed', 'door:locked'] as const) {
    events.on(type, (e) => heard.push(`${type} ${e.id}`));
  }
  events.on('noise:emitted', (e) => noises.push({ radius: e.radius, source: e.source }));
  const statics = createPoiColliders({
    world,
    rapier,
    surfaces,
    boxes: build.colliders,
    parkDropM: DROP_M,
  });
  statics.activate();
  const user = { x: 0, z: 0 };
  const interactables = createInteractableRegistry(8);
  const doors = createDoorRegistry({
    world,
    rapier,
    surfaces,
    events,
    user,
    parkDropM: DROP_M,
    interactables,
  });
  const meshes = doors.addPoi(POI, build.doors, build.rooms, {
    shell: new Material(),
    interior: new Material(),
  });
  doors.activate(POI);
  world.step();
  const count = () => (world as unknown as RAPIER.World).colliders.len();
  const info = (suffix: string): DoorInfo => {
    const d = doors.list().find((x) => x.id.endsWith(suffix));
    if (!d) throw new Error(`no door ${suffix}`);
    return d;
  };
  /** Steps the doors and the world (and a walking player) for `seconds`. */
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += DT) {
      doors.step(DT);
      each?.();
      world.step();
    }
  };
  return {
    world,
    rapier,
    surfaces,
    doors,
    interactables,
    meshes,
    heard,
    noises,
    statics,
    user,
    count,
    info,
    run,
  };
}

/** Signed distance of a point from a door's plane, + outside. */
const outside = (d: DoorInfo, p: { x: number; z: number }) =>
  (p.x - d.hinge[0]) * d.outward[0] + (p.z - d.hinge[2]) * d.outward[2];

/** The player's KCC walking `dir` (unit, horizontal) at walk speed each step; null: standing. */
function walker(s: ReturnType<typeof setup>, feet: Vector3) {
  const body = createPlayerBody(s.world, s.rapier, PLAYER_TUNING, feet);
  const dir = { x: 0, z: 0 };
  const desired = { x: 0, y: 0, z: 0 };
  const speed = PLAYER_TUNING.move.walkMps;
  const step = () => {
    desired.x = dir.x * speed * DT;
    desired.z = dir.z * speed * DT;
    body.controller.computeColliderMovement(
      body.collider,
      desired,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      body.obstacles,
    );
    const moved = body.controller.computedMovement();
    feet.x += moved.x;
    feet.y += moved.y;
    feet.z += moved.z;
    body.body.setNextKinematicTranslation(feet);
  };
  const teleport = (x: number, z: number) => {
    feet.x = x;
    feet.z = z;
    body.teleport(feet);
  };
  return { body, dir, step, teleport };
}

describe('doors', () => {
  it('hangs every prefab door in its state, partition doors indoors', () => {
    const s = setup();
    const list = s.doors.list();
    expect(list.map((d) => d.id).sort()).toEqual(build.doors.map((d) => d.id).sort());
    expect(s.info('door:house-front').state).toBe('closed');
    expect(s.info('door:house-0-p0-0').state).toBe('open');
    expect(s.info('door:shop-back').state).toBe('locked');
    expect(s.info('door:house-1-right-0').state).toBe('locked');
    expect(list.filter((d) => d.interior).map((d) => d.id)).toEqual([`${POI}/door:house-0-p0-0`]);
    expect(s.meshes.shell.length + s.meshes.interior.length).toBe(list.length);
    expect(s.meshes.interior.length).toBe(1);
    // The open one stands open into its room, the rest are shut.
    const open = s.info('door:house-0-p0-0');
    expect(open.angleDeg).toBeCloseTo(DOOR_TUNING.openDeg, 6);
    expect(list.every((d) => d.body === 'active')).toBe(true);
    const links = s.doors.doorLinks();
    expect(links.find((l) => l.id === open.id)?.open).toBe(true);
    expect(links.filter((l) => l.locked).length).toBe(2);
    s.doors.dispose();
  });

  it('blocks a ray through a shut doorway with its leaf, parked and back', () => {
    const s = setup();
    const front = s.info('door:house-front');
    const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    const cast = () => {
      const [cx, , cz] = front.center;
      ray.origin = { x: cx + front.outward[0], y: 1, z: cz + front.outward[2] };
      ray.dir = { x: -front.outward[0], y: 0, z: -front.outward[2] };
      const hit = (s.world as unknown as RAPIER.World).castRay(ray, 3, true);
      return hit ? s.doors.byCollider(hit.collider.handle) : null;
    };
    expect(cast()).toBe(front.id);
    const before = s.count();
    s.doors.park(POI);
    s.statics.park();
    s.world.step();
    expect(cast()).toBeNull();
    expect(s.info('door:house-front').body).toBe('parked');
    expect(s.count()).toBe(before);
    s.doors.activate(POI);
    s.statics.activate();
    s.world.step();
    expect(cast()).toBe(front.id);
    expect(s.count()).toBe(before);
    s.doors.dispose();
    expect(s.count()).toBe(before - build.doors.length);
  });

  it('stops the player at a shut door; opened, it swings away and lets them through', () => {
    const s = setup();
    const front = s.info('door:house-front');
    const [cx, cy, cz] = front.center;
    const feet = new Vector3(cx + front.outward[0] * 1.2, cy + 0.03, cz + front.outward[2] * 1.2);
    const p = walker(s, feet);
    p.dir.x = -front.outward[0];
    p.dir.z = -front.outward[2];
    let closest = Number.POSITIVE_INFINITY;
    s.run(2, () => {
      p.step();
      closest = Math.min(closest, outside(front, feet));
    });
    // Pressed against the leaf, never through it.
    expect(closest).toBeGreaterThan(PLAYER_TUNING.body.radiusM);
    expect(closest).toBeLessThan(PLAYER_TUNING.body.radiusM + 0.1);

    // Used from outside: it swings in, away from the player (who still leans on it).
    s.user.x = feet.x;
    s.user.z = feet.z;
    expect(s.doors.use(front.id)).toBe('opened');
    s.run(DOOR_TUNING.swingS + 0.2, () => p.step());
    const opened = s.info('door:house-front');
    expect(opened.state).toBe('open');
    // Its side, in world terms, points in from the outward normal.
    const yaw = (opened.yawDeg * Math.PI) / 180;
    const sideDotOut =
      opened.side * (Math.sin(yaw) * front.outward[0] + Math.cos(yaw) * front.outward[2]);
    expect(sideDotOut).toBeLessThan(0);
    // Walk on through.
    s.run(2.5, () => p.step());
    expect(outside(front, feet)).toBeLessThan(-0.8);
    expect(s.heard).toEqual([`door:opened ${front.id}`]);
    expect(s.noises).toEqual([{ radius: DOOR_TUNING.noiseM.open, source: 'object' }]);
    s.doors.dispose();
  });

  it('holds a closing door on the player in the doorway, then shuts with `door:closed`', () => {
    const s = setup();
    const door = s.info('door:house-0-p0-0');
    const [cx, cy, cz] = door.center;
    const feet = new Vector3(cx, cy + 0.03, cz);
    const p = walker(s, feet);
    s.world.step();
    expect(s.doors.use(door.id, { x: cx, z: cz })).toBeNull();
    s.run(2, () => p.step());
    const held = s.info('door:house-0-p0-0');
    expect(held.state).toBe('closing');
    expect(held.blocked).toBe(true);
    expect(held.angleDeg).toBeGreaterThan(20);
    expect(s.heard).toEqual([]);
    // Out of the way (into the room, 1.5 m off the doorway): it carries on and shuts.
    p.teleport(cx - door.outward[0] * 1.5, cz - door.outward[2] * 1.5);
    s.run(1, () => p.step());
    expect(s.info('door:house-0-p0-0').state).toBe('closed');
    expect(s.heard).toEqual([`door:closed ${door.id}`]);
    expect(s.noises.at(-1)?.radius).toBe(DOOR_TUNING.noiseM.close);
    s.doors.dispose();
  });

  it('a locked door rattles, stays shut and says so', () => {
    const s = setup();
    const door = s.info('door:shop-back');
    const [cx, , cz] = door.center;
    expect(s.doors.use(door.id, { x: cx + door.outward[0], z: cz + door.outward[2] })).toBe(
      'locked',
    );
    s.run(1);
    expect(s.info('door:shop-back').state).toBe('locked');
    expect(s.info('door:shop-back').angleDeg).toBe(0);
    expect(s.heard).toEqual([`door:locked ${door.id}`]);
    expect(s.noises).toEqual([{ radius: DOOR_TUNING.noiseM.locked, source: 'object' }]);
    // Unlocked, it opens.
    s.doors.lock(door.id, false);
    expect(s.doors.use(door.id)).toBe('opened');
    s.doors.dispose();
  });

  it('slams an open door shut with `door:slammed` and a far-heard noise', () => {
    const s = setup();
    const door = s.info('door:house-0-p0-0');
    expect(s.doors.slam(door.id)).toBe(true);
    s.run(DOOR_TUNING.slamS + 0.05);
    expect(s.info('door:house-0-p0-0').state).toBe('closed');
    expect(s.heard).toEqual([`door:slammed ${door.id}`]);
    expect(s.noises).toEqual([{ radius: DOOR_TUNING.noiseM.slam, source: 'object' }]);
    expect(s.doors.slam(door.id)).toBe(false);
    expect(s.doors.stats().events).toEqual({ opened: 0, closed: 0, slammed: 1, locked: 0 });
    s.doors.dispose();
  });

  it('swings away from whoever opens it: from inside, outward', () => {
    const s = setup();
    const front = s.info('door:house-front');
    const [cx, , cz] = front.center;
    const fromOutside = { x: cx + front.outward[0], z: cz + front.outward[2] };
    const fromInside = { x: cx - front.outward[0], z: cz - front.outward[2] };
    s.doors.use(front.id, fromInside);
    const sideIn = s.info('door:house-front').side;
    s.run(1.2);
    s.doors.use(front.id, fromInside);
    s.run(1.2);
    s.doors.use(front.id, fromOutside);
    expect(s.info('door:house-front').side).toBe(-sideIn);
    s.doors.dispose();
  });
});

describe('doors as interactables (P11.1)', () => {
  it('registers each door, binds its leaf collider and opens it from the eye', () => {
    const s = setup();
    const d = s.info('door:house-front');
    const item = s.interactables.get(d.id);
    if (!item) throw new Error('the front door is not registered');
    expect(item.kind).toBe('open');
    expect(item.available()).toBe(true);
    expect(item.hint).not.toBeNull();
    // Its point: over the doorway's middle at the focus height.
    expect(item.point.y).toBeCloseTo(d.center[1] + DOOR_TUNING.focusHeightM, 6);
    // The leaf's collider stands for it (the centre ray).
    let bound = 0;
    (s.world as unknown as RAPIER.World).colliders.forEach((c) => {
      if (s.interactables.byCollider(c.handle) === item) bound += 1;
    });
    expect(bound).toBe(1);
    // Used from outside: it opens away; the verb turns to close; counted as a use.
    expect(item.verb()).toBe('open');
    const [ox, , oz] = d.outward;
    item.interact({ x: d.center[0] + ox * 1.4, y: 1.6, z: d.center[2] + oz * 1.4 });
    expect(item.verb()).toBe('close');
    expect(s.doors.stats().uses).toBe(1);
    expect(s.heard).toEqual([`door:opened ${d.id}`]);
  });

  it('is unavailable while parked and leaves the registry on dispose', () => {
    const s = setup();
    const d = s.info('door:house-front');
    s.doors.park(POI);
    expect(s.interactables.get(d.id)?.available()).toBe(false);
    s.doors.activate(POI);
    expect(s.interactables.get(d.id)?.available()).toBe(true);
    s.doors.dispose();
    expect(s.interactables.size).toBe(0);
  });
});
