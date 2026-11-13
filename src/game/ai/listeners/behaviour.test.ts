import { LISTENERS_TUNING } from '@content/tuning/listeners';
import { createWards } from '@game/protections/wards';
import { describe, expect, it } from 'vitest';
import {
  createCursors,
  markView,
  moveCrowd,
  resetObservation,
  sightHeights,
  stepListener,
  testSight,
  wardCircleAt,
} from './behaviour';
import type { Crowd } from './crowd';
import { createCrowd } from './crowd';
import type { ListenerSet } from './placement';
import { POSE_LIE, POSE_SIT, POSE_STAND } from './placement';

const T = LISTENERS_TUNING;
const flat = () => 0;

/** A crowd of standing, waking shades at (x, z) pairs, with one radio far to the east. */
function crowdAt(points: readonly (readonly [number, number])[], wakes = true): Crowd {
  const n = points.length;
  const set: ListenerSet = {
    count: n,
    x: new Float32Array(points.map((p) => p[0])),
    y: new Float32Array(n),
    z: new Float32Array(points.map((p) => p[1])),
    face: new Float32Array(n),
    pose: new Uint8Array(n),
    scale: new Float32Array(n).fill(1),
    variant: new Float32Array(n),
    wakes: new Uint8Array(n).fill(wakes ? 1 : 0),
    groups: [],
    radios: new Float32Array([500, 0, 0]),
    floors: [],
  };
  return createCrowd(set, T);
}

const noWards = createWards();
const clock = () => 0;

describe('markView', () => {
  it('marks those in the frustum and moves the rest (awake, in range)', () => {
    const c = crowdAt([
      [0, -10],
      [0, 10],
      [0, -200],
    ]);
    resetObservation(c, 0);
    // In view: anything at negative z (before the player facing −z).
    const n = markView(c, 0, 0, 1, (i) => (c.z[i] ?? 0) < 0, T);
    expect(n).toBe(1);
    expect(Array.from(c.inView)).toEqual([1, 0, 0]);
    // In view and untested counts as observed: it waits for its ray; behind moves; out of range
    // stays.
    expect(Array.from(c.moving)).toEqual([0, 1, 0]);
  });

  it('leaves the ones that never wake alone', () => {
    const c = crowdAt([[0, 10]], false);
    resetObservation(c, 0);
    expect(markView(c, 0, 0, 1, () => false, T)).toBe(0);
    expect(c.moving[0]).toBe(0);
  });

  it('forgets a ray verdict when the shade leaves the view, and retests it on return', () => {
    const c = crowdAt([[0, -10]]);
    resetObservation(c, 0);
    markView(c, 0, 0, 1, () => true, T);
    testSight(c, createCursors(), 4, 1, () => true, T);
    expect(c.moving[0]).toBe(1);
    markView(c, 0, 0, 1.1, () => false, T);
    expect(c.tested[0]).toBe(0);
    markView(c, 0, 0, 1.2, () => true, T);
    // Back in view: observed until tested again.
    expect(c.moving[0]).toBe(0);
  });
});

describe('testSight', () => {
  it('tests the head, then the chest, and a clear line freezes it', () => {
    const c = crowdAt([[0, -10]]);
    resetObservation(c, 0);
    markView(c, 0, 0, 1, () => true, T);
    const heights: number[] = [];
    const rays = testSight(
      c,
      createCursors(),
      8,
      1,
      (_i, h) => {
        heights.push(h);
        // The head is hidden (a wall's top), the chest is not.
        return h > 1.3;
      },
      T,
    );
    expect(rays).toBe(2);
    expect(heights).toEqual([T.observe.headM, T.observe.chestM]);
    expect(c.seen[0]).toBe(1);
    expect(c.moving[0]).toBe(0);
  });

  it('lets a fully hidden one move', () => {
    const c = crowdAt([[0, -10]]);
    resetObservation(c, 0);
    markView(c, 0, 0, 1, () => true, T);
    expect(testSight(c, createCursors(), 8, 1, () => true, T)).toBe(2);
    expect(c.moving[0]).toBe(1);
  });

  it('keeps to the ray budget, round-robin, carrying on next frame', () => {
    const c = crowdAt(Array.from({ length: 10 }, (_, k) => [k, -10] as const));
    resetObservation(c, 0);
    markView(c, 0, 0, 1, () => true, T);
    const cursors = createCursors();
    const tested: number[] = [];
    const blocked = (i: number) => {
      tested.push(i);
      return false;
    };
    expect(testSight(c, cursors, 4, 1, blocked, T)).toBe(4);
    expect(tested).toEqual([0, 1, 2, 3]);
    expect(testSight(c, cursors, 4, 1, blocked, T)).toBe(4);
    expect(tested.slice(4)).toEqual([4, 5, 6, 7]);
    // Untested ones are still observed (frozen).
    expect(c.tested[9]).toBe(0);
    expect(c.moving[9]).toBe(0);
  });

  it('aims lower at a seated shade and lower still at one lying down', () => {
    const c = crowdAt([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
    c.pose[0] = POSE_STAND;
    c.pose[1] = POSE_SIT;
    c.pose[2] = POSE_LIE;
    const h = (i: number) => sightHeights(c, i, T, [0, 0])[0];
    expect(h(0)).toBeGreaterThan(h(1));
    expect(h(1)).toBeGreaterThan(h(2));
  });
});

describe('stepListener', () => {
  it('closes in at up to 2.5 m/s, stands up, faces the player and keeps to the ground', () => {
    const c = crowdAt([[0, 10]]);
    c.pose[0] = POSE_SIT;
    const d = stepListener(c, 0, 0.5, 0, 0, T, noWards, () => 0.4);
    expect(d).toBeCloseTo(10 - T.move.speedMps * 0.5, 4);
    expect(c.pose[0]).toBe(POSE_STAND);
    // Facing −z (toward the player at the origin): atan2(0, −1) = π.
    expect(Math.abs(c.face[0] ?? 0)).toBeCloseTo(Math.PI, 4);
    expect(c.y[0]).toBeCloseTo(0.4, 5);
  });

  it('comes no nearer than stopM', () => {
    const c = crowdAt([[0, 0.8]]);
    const d = stepListener(c, 0, 1, 0, 0, T, noWards, flat);
    expect(d).toBeCloseTo(T.move.stopM, 4);
  });

  it('never steps into a diya circle round the player: it waits at the edge', () => {
    const wards = createWards();
    wards.add({
      id: 'd',
      source: 'diya',
      shape: { kind: 'circle', x: 0, z: 0, radiusM: 6 },
      against: ['listener'],
      endsAtS: 100,
    });
    const c = crowdAt([[0, 8]]);
    for (let k = 0; k < 40; k++) stepListener(c, 0, 0.1, 0, 0, T, wards, flat);
    const r = Math.hypot(c.x[0] ?? 0, c.z[0] ?? 0);
    expect(r).toBeGreaterThanOrEqual(6);
    expect(r).toBeLessThan(6.3);
  });

  it('slides round a circle in its way to a player beyond it', () => {
    const wards = createWards();
    wards.add({
      id: 'd',
      source: 'diya',
      shape: { kind: 'circle', x: 0, z: 0, radiusM: 6 },
      against: ['listener'],
      endsAtS: 100,
    });
    // The player at (3, −12), the shade at (0, 8): the circle between them, a little off line.
    const c = crowdAt([[0, 8]]);
    for (let k = 0; k < 200; k++) {
      stepListener(c, 0, 0.1, 3, -12, T, wards, flat);
      expect(Math.hypot(c.x[0] ?? 0, c.z[0] ?? 0)).toBeGreaterThanOrEqual(6 - 1e-3);
    }
    expect(Math.hypot((c.x[0] ?? 0) - 3, (c.z[0] ?? 0) + 12)).toBeLessThan(1);
  });

  it('is backed out to the edge when a diya is lit on top of it', () => {
    const wards = createWards();
    wards.add({
      id: 'd',
      source: 'diya',
      shape: { kind: 'circle', x: 0, z: 2, radiusM: 6 },
      against: ['listener'],
      endsAtS: 100,
    });
    const c = crowdAt([[0, 3]]);
    stepListener(c, 0, 0.05, 0, 0, T, wards, flat);
    expect(Math.hypot((c.x[0] ?? 0) - 0, (c.z[0] ?? 0) - 2)).toBeGreaterThanOrEqual(6);
    expect(wardCircleAt(wards, c.x[0] ?? 0, c.z[0] ?? 0)).toBeNull();
  });

  it('ignores circles that hold back others only', () => {
    const wards = createWards();
    wards.add({
      id: 'salt',
      source: 'diya',
      shape: { kind: 'circle', x: 0, z: 0, radiusM: 6 },
      against: ['pishach'],
      endsAtS: 100,
    });
    const c = crowdAt([[0, 8]]);
    for (let k = 0; k < 40; k++) stepListener(c, 0, 0.1, 0, 0, T, wards, flat);
    expect(Math.hypot(c.x[0] ?? 0, c.z[0] ?? 0)).toBeCloseTo(T.move.stopM, 3);
  });

  it('turns its head toward its radio as it goes', () => {
    const c = crowdAt([[0, 10]]);
    stepListener(c, 0, 0.5, 0, 0, T, noWards, flat);
    // Facing −z, the radio far to the east (+x): to its right, a negative turn of about 90°.
    expect(c.head[0]).toBeCloseTo(-Math.PI / 2, 1);
    expect(c.head[0]).toBeLessThan(0);
  });
});

describe('moveCrowd', () => {
  it('moves only the moving ones, each by the time it waited (at most maxStepS)', () => {
    const c = crowdAt([
      [0, 10],
      [0, -10],
    ]);
    resetObservation(c, 0);
    c.moving[0] = 1;
    const reached = moveCrowd(
      c,
      createCursors(),
      10,
      { x: 0, y: 0, z: 0 },
      T,
      noWards,
      flat,
      clock,
    );
    expect(reached).toBe(-1);
    expect(c.z[0]).toBeCloseTo(10 - T.move.speedMps * T.move.maxStepS, 4);
    expect(c.z[1]).toBe(-10);
  });

  it('reports the one that came within reach', () => {
    const c = crowdAt([
      [0, 10],
      [0, 1.2],
    ]);
    resetObservation(c, 0);
    c.moving.fill(1);
    const player = { x: 0, y: 0, z: 0 };
    expect(moveCrowd(c, createCursors(), 0.2, player, T, noWards, flat, clock)).toBe(1);
  });

  it('not when the shade is far above or below the player', () => {
    const c = crowdAt([[0, 1.2]]);
    resetObservation(c, 0);
    c.moving.fill(1);
    c.y[0] = 3;
    const player = { x: 0, y: 0, z: 0 };
    expect(moveCrowd(c, createCursors(), 0.2, player, T, noWards, flat, clock)).toBe(-1);
  });

  it('stops when its time slice is spent and carries on from there next frame', () => {
    const c = crowdAt(Array.from({ length: 64 }, (_, k) => [k, 50] as const));
    resetObservation(c, 0);
    c.moving.fill(1);
    let ms = 0;
    // Each look at the clock: a full slice gone.
    const slow = () => {
      ms += T.move.sliceMs + 0.01;
      return ms;
    };
    const cursors = createCursors();
    moveCrowd(c, cursors, 0.1, { x: 0, y: 0, z: 0 }, T, noWards, flat, slow);
    expect(cursors.move).toBe(16);
    expect(c.z[15]).toBeLessThan(50);
    expect(c.z[16]).toBe(50);
    // Those it missed catch up on the time they waited (the clamp's worth).
    moveCrowd(c, cursors, 0.2, { x: 0, y: 0, z: 0 }, T, noWards, flat, slow);
    expect(cursors.move).toBe(32);
    expect(c.z[16]).toBeLessThan(50 - T.move.speedMps * 0.19);
  });
});
