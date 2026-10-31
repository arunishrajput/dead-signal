import { DOOR_SOUNDS } from '@content/audio/doors';
import { DOOR_TUNING } from '@content/tuning/doors';
import { doorLeafGeometry } from '@game/buildings/kit';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import type { DoorEvent, DoorSim, LeafPose } from './doors';
import {
  awaySide,
  createDoorSim,
  doorMotion,
  easeIn,
  easeInOut,
  geometryBounds,
  inwardSide,
  leafAngle,
  leafPoint,
  leafPose,
  lockDoor,
  mirrorLeafZ,
  operateDoor,
  rattleAngle,
  sideOf,
  slamDoor,
  stepDoor,
  swingAngle,
} from './doors';

const M = doorMotion(DOOR_TUNING);
const DT = 1 / 60;

/** Steps until the swing ends (or `maxS`); the events and the time it took. */
function run(
  d: DoorSim,
  maxS = 5,
  blocked?: (angle: number, t: number) => boolean,
): { events: DoorEvent[]; seconds: number } {
  const events: DoorEvent[] = [];
  let t = 0;
  while (t < maxS && (d.swing !== 'none' || d.rattleS >= 0)) {
    const e = stepDoor(d, DT, M, blocked ? (a) => blocked(a, t) : undefined);
    t += DT;
    if (e) events.push(e);
  }
  return { events, seconds: t };
}

describe('door tuning and sounds', () => {
  it('reads GDD §7.4 noise and swings in about a second', () => {
    expect(DOOR_TUNING.noiseM.open).toBe(5);
    expect(DOOR_TUNING.noiseM.slam).toBe(15);
    expect(M.openRad).toBeCloseTo((100 * Math.PI) / 180, 6);
    expect(DOOR_TUNING.reachM).toBe(2.2);
  });

  it('names only recorded sounds the registry has', () => {
    for (const set of Object.values(DOOR_SOUNDS)) {
      for (let i = 1; i <= set.count; i++) {
        const id = `${set.sounds}-${String(i).padStart(2, '0')}`;
        expect(Object.keys(ASSETS), id).toContain(id);
      }
    }
  });
});

describe('easing', () => {
  it('eases in and out through the middle, slow at both ends', () => {
    expect(easeInOut(0, 2.4)).toBe(0);
    expect(easeInOut(1, 2.4)).toBe(1);
    expect(easeInOut(0.5, 2.4)).toBeCloseTo(0.5, 9);
    expect(easeInOut(0.1, 2.4)).toBeLessThan(0.05);
    expect(easeInOut(0.9, 2.4)).toBeGreaterThan(0.95);
    let last = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const e = easeInOut(t, 2.4);
      expect(e).toBeGreaterThanOrEqual(last);
      last = e;
    }
  });

  it('slams accelerate all the way', () => {
    expect(easeIn(0.5, 2)).toBeCloseTo(0.25, 9);
    expect(easeIn(2, 2)).toBe(1);
  });
});

describe('sides', () => {
  it('tells the two sides of a door plane apart and swings away from the user', () => {
    // Yaw 0: the frame's +z is world +z.
    expect(sideOf(0, 0, 0, 0.4, 1)).toBe(1);
    expect(sideOf(0, 0, 0, 0.4, -1)).toBe(-1);
    expect(awaySide(0, 0, 0, 0.4, 1)).toBe(-1);
    expect(awaySide(0, 0, 0, 0.4, -1)).toBe(1);
    // Turned a quarter: the frame's +z is world +x.
    expect(sideOf(5, 5, Math.PI / 2, 6, 5)).toBe(1);
    expect(awaySide(5, 5, Math.PI / 2, 6, 5)).toBe(-1);
  });

  it('stands an open door inside, away from its outward normal', () => {
    expect(inwardSide(0, 0, -1)).toBe(1);
    expect(inwardSide(0, 0, 1)).toBe(-1);
    expect(inwardSide(Math.PI, 0, 1)).toBe(1);
  });
});

describe('the state machine', () => {
  it('opens in about the swing time and stays open, announcing the start only', () => {
    const d = createDoorSim('closed', 1, M);
    expect(operateDoor(d, -1, M)).toBe('opened');
    expect(d.state).toBe('opening');
    expect(d.side).toBe(-1);
    const { events, seconds } = run(d);
    expect(events).toEqual([]);
    expect(d.state).toBe('open');
    expect(d.angle).toBe(M.openRad);
    expect(seconds).toBeGreaterThanOrEqual(DOOR_TUNING.swingS - 1e-9);
    expect(seconds).toBeLessThan(DOOR_TUNING.swingS + 2 * DT);
  });

  it('starts and ends a swing slowly (ease in and out)', () => {
    const d = createDoorSim('closed', 1, M);
    operateDoor(d, 1, M);
    stepDoor(d, DT, M);
    const first = d.angle;
    expect(first).toBeLessThan(M.openRad * 0.01);
    const angles: number[] = [];
    run(d, 5, (a) => {
      angles.push(a);
      return false;
    });
    const n = angles.length;
    const lastStep = (angles[n - 1] ?? 0) - (angles[n - 2] ?? 0);
    const midStep = (angles[(n >> 1) + 1] ?? 0) - (angles[n >> 1] ?? 0);
    expect(lastStep).toBeLessThan(midStep * 0.2);
  });

  it('closes with `closed` as the leaf meets the frame', () => {
    const d = createDoorSim('open', 1, M);
    expect(operateDoor(d, -1, M)).toBeNull();
    expect(d.state).toBe('closing');
    // Already open toward +1: it closes on that side whatever side it is used from.
    expect(d.side).toBe(1);
    const { events } = run(d);
    expect(events).toEqual(['closed']);
    expect(d.state).toBe('closed');
    expect(d.angle).toBe(0);
  });

  it('reverses mid-swing from where it is, in its share of the time', () => {
    const d = createDoorSim('closed', 1, M);
    operateDoor(d, 1, M);
    for (let i = 0; i < 27; i++) stepDoor(d, DT, M);
    const halfway = d.angle;
    expect(halfway).toBeGreaterThan(M.openRad * 0.3);
    expect(halfway).toBeLessThan(M.openRad * 0.7);
    expect(operateDoor(d, -1, M)).toBeNull();
    expect(d.state).toBe('closing');
    expect(d.side).toBe(1);
    expect(d.fromRad).toBe(halfway);
    expect(d.durationS).toBeCloseTo(
      Math.max(DOOR_TUNING.minSwingS, (DOOR_TUNING.swingS * halfway) / M.openRad),
      9,
    );
    // Caught again on its way shut: open once more (and announced).
    stepDoor(d, DT, M);
    expect(operateDoor(d, -1, M)).toBe('opened');
    expect(d.state).toBe('opening');
    expect(d.side).toBe(1);
    run(d);
    expect(d.state).toBe('open');
  });

  it('slams shut in about the slam time with `slammed`; a shut door cannot slam', () => {
    const d = createDoorSim('open', -1, M);
    expect(slamDoor(d, M)).toBe(true);
    expect(d.state).toBe('closing');
    const { events, seconds } = run(d);
    expect(events).toEqual(['slammed']);
    expect(d.state).toBe('closed');
    expect(seconds).toBeLessThan(DOOR_TUNING.slamS + 2 * DT);
    expect(slamDoor(d, M)).toBe(false);
    expect(slamDoor(createDoorSim('locked', 1, M), M)).toBe(false);
  });

  it('a slam accelerates: the first half of its time covers a quarter of the way', () => {
    const d = createDoorSim('open', 1, M);
    slamDoor(d, M);
    expect(swingAngle(d, d.durationS / 2, M)).toBeCloseTo(M.openRad * 0.75, 6);
  });

  it('a locked door rattles and stays shut', () => {
    const d = createDoorSim('locked', 1, M);
    expect(operateDoor(d, -1, M)).toBe('locked');
    expect(d.state).toBe('locked');
    expect(d.side).toBe(-1);
    let peak = 0;
    const events: DoorEvent[] = [];
    for (let t = 0; t < 1; t += DT) {
      const e = stepDoor(d, DT, M);
      if (e) events.push(e);
      peak = Math.max(peak, leafAngle(d, M));
    }
    expect(events).toEqual([]);
    expect(peak).toBeGreaterThan(M.rattleRad * 0.3);
    expect(peak).toBeLessThanOrEqual(M.rattleRad);
    expect(d.rattleS).toBe(-1);
    expect(d.angle).toBe(0);
    expect(leafAngle(d, M)).toBe(0);
    expect(d.state).toBe('locked');
  });

  it('the rattle knocks back to shut and dies away', () => {
    expect(rattleAngle(0, M)).toBe(0);
    expect(rattleAngle(M.rattleS / M.knocks, M)).toBeCloseTo(0, 9);
    expect(rattleAngle(M.rattleS, M)).toBe(0);
    expect(rattleAngle(-1, M)).toBe(0);
  });

  it('locks a shut door at once, an open one when it next shuts; unlocks', () => {
    const shut = createDoorSim('closed', 1, M);
    lockDoor(shut, true);
    expect(shut.state).toBe('locked');
    lockDoor(shut, false);
    expect(shut.state).toBe('closed');
    expect(operateDoor(shut, 1, M)).toBe('opened');

    const open = createDoorSim('open', 1, M);
    lockDoor(open, true);
    expect(open.state).toBe('open');
    operateDoor(open, 1, M);
    expect(run(open).events).toEqual(['closed']);
    expect(open.state).toBe('locked');
    expect(operateDoor(open, 1, M)).toBe('locked');
  });

  it('holds while blocked and carries on once clear', () => {
    const d = createDoorSim('closed', 1, M);
    operateDoor(d, 1, M);
    for (let i = 0; i < 20; i++) stepDoor(d, DT, M);
    const held = d.angle;
    const elapsed = d.elapsedS;
    for (let i = 0; i < 30; i++) expect(stepDoor(d, DT, M, () => true)).toBeNull();
    expect(d.blocked).toBe(true);
    expect(d.angle).toBe(held);
    expect(d.elapsedS).toBe(elapsed);
    expect(d.state).toBe('opening');
    stepDoor(d, DT, M, () => false);
    expect(d.blocked).toBe(false);
    expect(d.angle).toBeGreaterThan(held);
    run(d);
    expect(d.state).toBe('open');
  });

  it('a blocked rattle stops at once', () => {
    const d = createDoorSim('locked', 1, M);
    operateDoor(d, 1, M);
    stepDoor(d, DT, M, () => true);
    expect(d.rattleS).toBe(-1);
  });

  it('an open prefab door stands open on its side', () => {
    const d = createDoorSim('open', -1, M);
    expect(d.state).toBe('open');
    expect(d.angle).toBe(M.openRad);
    expect(d.side).toBe(-1);
  });
});

describe('the leaf', () => {
  const pivots = { plus: 0.05, minus: 0.02 };
  const pose: LeafPose = { x: 0, y: 0, z: 0, yawRad: 0 };
  const p = { x: 0, y: 0, z: 0 };

  it('is the door frame when shut', () => {
    leafPose(1, 2, 3, 0.7, 1, 0, pivots, pose);
    expect(pose.x).toBeCloseTo(1, 12);
    expect(pose.y).toBe(2);
    expect(pose.z).toBeCloseTo(3, 12);
    expect(pose.yawRad).toBe(0.7);
  });

  it('swings its latch end toward the side, about the hinge line on that face', () => {
    for (const side of [1, -1] as const) {
      const face = side > 0 ? pivots.plus : pivots.minus;
      for (const yaw of [0, 0.4, Math.PI / 2, -2]) {
        for (const angle of [0.3, Math.PI / 2, M.openRad]) {
          leafPose(4, 0, -2, yaw, side, angle, pivots, pose);
          // The hinge corner on the swing's face stays where it was.
          leafPoint(pose, 0, 0, side * face, p);
          expect(p.x).toBeCloseTo(4 + side * face * Math.sin(yaw), 9);
          expect(p.z).toBeCloseTo(-2 + side * face * Math.cos(yaw), 9);
          // The latch end moves to the swing's side of the door plane.
          leafPoint(pose, 0.9, 0, 0, p);
          expect(sideOf(4, -2, yaw, p.x, p.z)).toBe(side);
        }
      }
    }
    // A quarter turn toward +z (yaw 0): the leaf lies along +z from the pivot.
    leafPose(0, 0, 0, 0, 1, Math.PI / 2, pivots, pose);
    leafPoint(pose, 0.9, 0, 0, p);
    expect(p.x).toBeCloseTo(pivots.plus, 9);
    expect(p.z).toBeCloseTo(0.9 + pivots.plus, 9);
  });

  it('bounds the kit leaf and mirrors it with its faces still outward', () => {
    const leaf = doorLeafGeometry(0.86, 2.03);
    const box = geometryBounds(leaf);
    expect(box.min[0]).toBeCloseTo(0, 6);
    expect(box.max[0]).toBeCloseTo(0.86, 6);
    expect(box.min[1]).toBeCloseTo(0, 6);
    expect(box.max[1]).toBeCloseTo(2.03, 6);
    // Ledges on the inside (+z).
    expect(box.max[2]).toBeGreaterThan(-box.min[2]);

    const mirrored = mirrorLeafZ(leaf);
    const mbox = geometryBounds(mirrored);
    expect(mbox.min[2]).toBeCloseTo(-box.max[2], 9);
    expect(mbox.max[2]).toBeCloseTo(-box.min[2], 9);
    expect(mirrored.indices.length).toBe(leaf.indices.length);
    // Every triangle still winds counter-clockwise about its vertex normal.
    const pos = mirrored.positions;
    const nor = mirrored.normals;
    const idx = mirrored.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] ?? 0, idx[t + 1] ?? 0, idx[t + 2] ?? 0];
      const ux = (pos[b * 3] ?? 0) - (pos[a * 3] ?? 0);
      const uy = (pos[b * 3 + 1] ?? 0) - (pos[a * 3 + 1] ?? 0);
      const uz = (pos[b * 3 + 2] ?? 0) - (pos[a * 3 + 2] ?? 0);
      const vx = (pos[c * 3] ?? 0) - (pos[a * 3] ?? 0);
      const vy = (pos[c * 3 + 1] ?? 0) - (pos[a * 3 + 1] ?? 0);
      const vz = (pos[c * 3 + 2] ?? 0) - (pos[a * 3 + 2] ?? 0);
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      const dot = cx * (nor[a * 3] ?? 0) + cy * (nor[a * 3 + 1] ?? 0) + cz * (nor[a * 3 + 2] ?? 0);
      expect(dot).toBeGreaterThan(0);
    }
    // The original is untouched.
    expect(geometryBounds(leaf).max[2]).toBe(box.max[2]);
  });
});
