import { describe, expect, it } from 'vitest';
import type { Mover, MoverTuning, PathPoint } from './steering';
import {
  angleDelta,
  clearPath,
  createMover,
  setPath,
  steerToward,
  stepMover,
  turnRateRadPerS,
  yawToward,
} from './steering';

// Roughly the Chudail (GDD §8.1: chase 5.8 m/s upright, 7.2 m/s on all fours).
const T: MoverTuning = {
  speedsMps: { still: 0, creep: 0.8, walk: 1.6, run: 5.8, sprint: 7.2 },
  accelMps2: 6,
  decelMps2: 10,
  turnDegPerS: 270,
  turnAtSpeed: 0.5,
  lookAheadM: 0.8,
  arriveM: 0.3,
  slowRadiusM: 2,
  turnInPlaceDeg: 75,
};

const p = (x: number, z: number, link: string | null = null): PathPoint => ({ x, y: 0, z, link });

// Starts at the origin facing −Z: 20 m north, then 15 m east.
const L_PATH = [p(0, 0), p(0, -20), p(15, -20)];

const moverOn = (points: readonly PathPoint[], mode: Mover['mode'] = 'run'): Mover => {
  const m = createMover();
  m.mode = mode;
  setPath(m, points);
  return m;
};

const dist = (m: Mover, x: number, z: number): number => Math.hypot(m.x - x, m.z - z);

/** Steps at `hz` until arrival (or `maxS`); returns the seconds taken and the links reported. */
const run = (
  m: Mover,
  hz: number,
  maxS = 60,
  onStep?: (m: Mover, before: { x: number; z: number; yaw: number; speed: number }) => void,
) => {
  const dt = 1 / hz;
  const links: string[] = [];
  let s = 0;
  for (; s < maxS && !m.arrived; s += dt) {
    const before = { x: m.x, z: m.z, yaw: m.yawRad, speed: m.speedMps };
    const link = stepMover(T, m, dt);
    if (link !== null) links.push(link);
    onStep?.(m, before);
  }
  return { seconds: s, links };
};

describe('angleDelta', () => {
  it('gives the signed smallest angle, wrapping around ±π', () => {
    expect(angleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(angleDelta(Math.PI / 2, 0)).toBeCloseTo(-Math.PI / 2, 12);
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 12);
    expect(angleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 12);
    expect(angleDelta(10 * Math.PI + 0.1, 0)).toBeCloseTo(-0.1, 9);
    expect(angleDelta(1.234, 1.234)).toBe(0);
  });

  it('returns π (never −π) for opposite headings', () => {
    expect(angleDelta(0, Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(angleDelta(0, -Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(angleDelta(Math.PI, 0)).toBeCloseTo(Math.PI, 12);
  });

  it('faces −Z at yaw 0 (the camera convention)', () => {
    expect(yawToward(0, -1)).toBeCloseTo(0, 12);
    expect(yawToward(-1, 0)).toBeCloseTo(Math.PI / 2, 12);
    expect(Math.abs(yawToward(0, 1))).toBeCloseTo(Math.PI, 12);
  });
});

describe('stepMover', () => {
  it('follows an L-shaped path to the end and stops within arriveM', () => {
    const m = moverOn(L_PATH);
    const { seconds } = run(m, 60);
    expect(m.arrived).toBe(true);
    expect(m.speedMps).toBe(0);
    expect(m.pathIndex).toBe(m.pathCount);
    expect(dist(m, 15, -20)).toBeLessThanOrEqual(T.arriveM);
    // 35 m at up to 5.8 m/s, with a corner and the slow-down: a few seconds, no wandering.
    expect(seconds).toBeGreaterThan(35 / 5.8);
    expect(seconds).toBeLessThan(10);
    // Staying put once arrived.
    const at = { x: m.x, z: m.z };
    for (let i = 0; i < 30; i++) expect(stepMover(T, m, 1 / 60)).toBeNull();
    expect(dist(m, at.x, at.z)).toBe(0);
  });

  it('never exceeds the mode speed or the turn rate', () => {
    for (const mode of ['walk', 'run', 'sprint'] as const) {
      const m = moverOn([p(0, 0), p(0, -10), p(8, -14), p(-6, -18), p(-6, -2), p(10, 4)], mode);
      let maxSpeed = 0;
      let worstTurnRatio = 0;
      run(m, 60, 60, (after, before) => {
        maxSpeed = Math.max(maxSpeed, after.speedMps);
        const allowed = turnRateRadPerS(T, before.speed) / 60;
        worstTurnRatio = Math.max(
          worstTurnRatio,
          Math.abs(angleDelta(before.yaw, after.yawRad)) / allowed,
        );
      });
      expect(m.arrived).toBe(true);
      expect(maxSpeed).toBeLessThanOrEqual(T.speedsMps[mode] + 1e-9);
      expect(maxSpeed).toBeGreaterThan(T.speedsMps[mode] * 0.95); // it does get up to speed
      expect(worstTurnRatio).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('turns slower at speed', () => {
    expect(turnRateRadPerS(T, 0)).toBeCloseTo((270 * Math.PI) / 180, 12);
    expect(turnRateRadPerS(T, T.speedsMps.walk)).toBeCloseTo((270 * Math.PI) / 180, 12);
    // At twice walk speed with turnAtSpeed 0.5: 1 / 1.5 of the rate.
    expect(turnRateRadPerS(T, 3.2)).toBeCloseTo((270 * Math.PI) / 180 / 1.5, 12);
  });

  it('turns in place for a U-turn before moving off', () => {
    // Facing −Z, the target 10 m behind it (+Z).
    const m = moverOn([p(0, 10)]);
    let movedWhileFacingAway = 0;
    let steps = 0;
    run(m, 60, 10, (after, before) => {
      steps++;
      const offAfter = Math.abs(angleDelta(after.yawRad, yawToward(-after.x, 10 - after.z)));
      if (offAfter > (T.turnInPlaceDeg * Math.PI) / 180) {
        movedWhileFacingAway += Math.hypot(after.x - before.x, after.z - before.z);
      }
    });
    expect(steps).toBeGreaterThan(20); // 105° at 270°/s before it may move: ≥ 0.39 s
    expect(movedWhileFacingAway).toBe(0);
    expect(m.arrived).toBe(true);
    expect(dist(m, 0, 10)).toBeLessThanOrEqual(T.arriveM);
  });

  it('brakes rather than stopping dead when a sharp turn comes at speed', () => {
    const m = moverOn([p(0, -30)]);
    run(m, 60, 3);
    expect(m.speedMps).toBeCloseTo(5.8, 6);
    setPath(m, [p(m.x, m.z + 10)]); // straight behind
    stepMover(T, m, 1 / 60);
    expect(m.speedMps).toBeCloseTo(5.8 - T.decelMps2 / 60, 6);
  });

  it('slows down approaching the end', () => {
    const m = moverOn([p(0, 0), p(0, -30)]);
    const samples: { remaining: number; speed: number }[] = [];
    run(m, 60, 60, (after) => samples.push({ remaining: -30 - after.z, speed: after.speedMps }));
    const at = (metres: number) =>
      samples.find((s) => Math.abs(s.remaining) <= metres)?.speed ?? Number.NaN;
    expect(at(5)).toBeCloseTo(5.8, 6); // cruising before the slow radius
    expect(at(1)).toBeLessThan(5.8 * 0.55);
    expect(at(0.5)).toBeLessThan(5.8 * 0.3);
    // Monotonic slow-down over the last 2 m.
    const tail = samples.filter((s) => Math.abs(s.remaining) <= T.slowRadiusM);
    for (let i = 1; i < tail.length; i++) {
      expect((tail[i] as (typeof tail)[0]).speed).toBeLessThanOrEqual(
        (tail[i - 1] as (typeof tail)[0]).speed,
      );
    }
  });

  it('reports a link id once, when it reaches the link corner', () => {
    const m = moverOn([p(0, 0), p(0, -8), p(0, -9.5, 'door:haveli-front'), p(0, -11), p(6, -11)]);
    const reports: { link: string; distM: number; index: number }[] = [];
    for (let s = 0; s < 30 && !m.arrived; s += 1 / 60) {
      const link = stepMover(T, m, 1 / 60);
      if (link !== null) reports.push({ link, distM: dist(m, 0, -9.5), index: m.pathIndex });
    }
    expect(m.arrived).toBe(true);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.link).toBe('door:haveli-front');
    expect(reports[0]?.index).toBe(3); // already approaching the corner after the link
    // Link corners are reached within arriveM (lined up on the door), not cut by the look-ahead.
    expect(reports[0]?.distM).toBeLessThanOrEqual(T.arriveM + 5.8 / 60);
  });

  it('cuts plain corners by up to the look-ahead (smoothing)', () => {
    const m = moverOn(L_PATH);
    let closest = Number.POSITIVE_INFINITY;
    run(m, 60, 60, (after) => {
      closest = Math.min(closest, dist(after, 0, -20));
    });
    expect(closest).toBeGreaterThan(0.05);
    expect(closest).toBeLessThan(T.lookAheadM + 0.2);
  });

  it('is frame-rate independent: 30 and 120 Hz trace the same path', () => {
    const at30 = moverOn(L_PATH);
    const at120 = moverOn(L_PATH);
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 30; k++) stepMover(T, at30, 1 / 30);
      for (let k = 0; k < 120; k++) stepMover(T, at120, 1 / 120);
      expect(dist(at30, at120.x, at120.z)).toBeLessThan(0.1);
    }
    const end30 = run(at30, 30);
    const end120 = run(at120, 120);
    expect(at30.arrived && at120.arrived).toBe(true);
    expect(dist(at30, at120.x, at120.z)).toBeLessThan(0.1);
    expect(Math.abs(end30.seconds - end120.seconds)).toBeLessThan(0.1);
  });

  it('only brakes without a path, and clearPath resets it', () => {
    const m = moverOn([p(0, -50)]);
    run(m, 60, 2);
    const speed = m.speedMps;
    clearPath(m);
    expect(m.pathCount).toBe(0);
    expect(m.arrived).toBe(false);
    const z = m.z;
    stepMover(T, m, 1 / 60);
    expect(m.speedMps).toBeCloseTo(speed - T.decelMps2 / 60, 9);
    expect(m.z).toBeLessThan(z); // still rolling forward while braking
    for (let i = 0; i < 120; i++) stepMover(T, m, 1 / 60);
    expect(m.speedMps).toBe(0);
  });

  it('copies at most its capacity of corners and clears stale links', () => {
    const m = createMover(3);
    setPath(m, [p(0, -1, 'a'), p(0, -2, 'b'), p(0, -3), p(0, -4), p(0, -5)]);
    expect(m.pathCount).toBe(3);
    expect(Array.from(m.path)).toEqual([0, 0, -1, 0, 0, -2, 0, 0, -3]);
    expect(m.links).toEqual(['a', 'b', null]);
    setPath(m, [p(0, -1)]);
    expect(m.links).toEqual([null, null, null]);
    expect(() => createMover(0)).toThrow();
  });
});

describe('steerToward', () => {
  it('turns, runs and brakes to a stop within arriveM of the point', () => {
    const m = createMover();
    m.mode = 'run';
    for (let i = 0; i < 600; i++) steerToward(T, m, 12, 5, 1 / 60);
    expect(dist(m, 12, 5)).toBeLessThanOrEqual(T.arriveM);
    expect(m.speedMps).toBe(0);
    expect(m.pathCount).toBe(0);
  });

  it('keeps to the same speed and turn limits as path following', () => {
    const m = createMover();
    m.mode = 'sprint';
    let maxSpeed = 0;
    for (let i = 0; i < 600; i++) {
      const yaw = m.yawRad;
      const speed = m.speedMps;
      // A target circling the mover keeps it turning.
      const a = i * 0.02;
      steerToward(T, m, m.x + Math.cos(a) * 10, m.z + Math.sin(a) * 10, 1 / 60);
      maxSpeed = Math.max(maxSpeed, m.speedMps);
      expect(Math.abs(angleDelta(yaw, m.yawRad))).toBeLessThanOrEqual(
        turnRateRadPerS(T, speed) / 60 + 1e-9,
      );
    }
    expect(maxSpeed).toBeLessThanOrEqual(7.2 + 1e-9);
  });
});
