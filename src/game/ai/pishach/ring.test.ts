import { describe, expect, it } from 'vitest';
import {
  assignSlots,
  bearing,
  bearingSpread,
  createAssignScratch,
  DEG,
  ringRadius,
  turnToward,
  wrapAngle,
} from './ring';

describe('ring geometry', () => {
  it('measures bearings in the yaw convention (0 faces −z, positive turns left)', () => {
    expect(bearing(0, 0, 0, -5)).toBeCloseTo(0);
    expect(bearing(0, 0, -5, 0)).toBeCloseTo(Math.PI / 2);
    expect(bearing(0, 0, 5, 0)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(bearing(0, 0, 0, 5))).toBeCloseTo(Math.PI);
  });

  it('wraps angles into (−π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(7 * DEG + 4 * Math.PI)).toBeCloseTo(7 * DEG);
  });

  it('tightens the ring linearly from its start to its minimum', () => {
    const t = { startM: 9, minM: 4, tightenS: 20 };
    expect(ringRadius(t, 0)).toBe(9);
    expect(ringRadius(t, 10)).toBeCloseTo(6.5);
    expect(ringRadius(t, 20)).toBe(4);
    expect(ringRadius(t, 99)).toBe(4);
    expect(ringRadius(t, -3)).toBe(9);
  });

  it('turns toward a bearing at a capped rate, the short way round', () => {
    expect(turnToward(0, 1, 0.25)).toBeCloseTo(0.25);
    expect(turnToward(0, 0.1, 0.25)).toBeCloseTo(0.1);
    // From 170° to −170° is 20° to the left, not 340° to the right.
    expect(turnToward(170 * DEG, -170 * DEG, 5 * DEG) / DEG).toBeCloseTo(175);
  });

  it('measures how far round a point a set of bearings spreads', () => {
    expect(bearingSpread([0])).toBe(0);
    expect(bearingSpread([0, Math.PI / 2]) / DEG).toBeCloseTo(90);
    const ring = [0, 85, -85, 155, -155].map((d) => d * DEG);
    expect(bearingSpread(ring) / DEG).toBeCloseTo(275);
  });
});

describe('assignSlots', () => {
  const offsets = [0, 100, -100, 180].map((d) => d * DEG);
  const slots = Int32Array.from([1, 2, 3]);

  it('gives each member the slot on its own side', () => {
    const out = new Int32Array(8);
    // Member 0 is on the right (−90°), member 1 behind (175°), member 2 on the left (80°).
    const rel = [-90 * DEG, 175 * DEG, 80 * DEG];
    assignSlots(rel, 3, offsets, slots, [-1, -1, -1], out, 0, createAssignScratch());
    expect([...out.slice(0, 3)]).toEqual([2, 3, 1]);
  });

  it('keeps members in their order round the circle (no two cross paths)', () => {
    const out = new Int32Array(8);
    // All three bunched on the left (60°, 90°, 120°): the one nearest the front goes on round it
    // to the right flank, the middle one holds the left flank, the last takes the rear.
    const rel = [60 * DEG, 90 * DEG, 120 * DEG];
    assignSlots(rel, 3, offsets, slots, [-1, -1, -1], out, 0, createAssignScratch());
    const got = [...out.slice(0, 3)];
    expect(new Set(got).size).toBe(3);
    expect(got).toEqual([2, 1, 3]);
  });

  it('keeps the current assignment unless a new one saves enough turning', () => {
    const out = new Int32Array(8);
    const scratch = createAssignScratch();
    const rel = [-90 * DEG, 175 * DEG, 80 * DEG];
    // A slightly worse current one is kept within the hysteresis…
    const current = [3, 2, 1];
    assignSlots(rel, 3, offsets, slots, current, out, 400 * DEG, scratch);
    expect([...out.slice(0, 3)]).toEqual([3, 2, 1]);
    // …and replaced without it.
    assignSlots(rel, 3, offsets, slots, current, out, 0, scratch);
    expect([...out.slice(0, 3)]).toEqual([2, 3, 1]);
  });

  it('replaces an invalid current assignment (a duplicate, a slot not offered)', () => {
    const out = new Int32Array(8);
    const rel = [-90 * DEG, 175 * DEG, 80 * DEG];
    assignSlots(rel, 3, offsets, slots, [2, 2, 1], out, 10, createAssignScratch());
    expect(new Set(out.slice(0, 3)).size).toBe(3);
    assignSlots(rel, 3, offsets, slots, [0, 3, 1], out, 10, createAssignScratch());
    expect([...out.slice(0, 3)]).not.toContain(0);
  });
});
