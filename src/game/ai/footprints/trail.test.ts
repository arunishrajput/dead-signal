import { FOOTPRINTS_TUNING } from '@content/tuning/footprints';
import { QUALITY_TIERS } from '@engine/render/quality';
import { describe, expect, it } from 'vitest';
import { placeFoot, stepLength, wrapAngle, yawAlong } from './stride';
import {
  createFootprintTrail,
  createFootprintView,
  footprintFade,
  footprintLifeS,
  LEFT_FOOT,
  RIGHT_FOOT,
} from './trail';

const FADE = { inS: 1, holdS: 10, outS: 4 };

const lay = (trail: ReturnType<typeof createFootprintTrail>, n: number, atS = 0): void => {
  for (let i = 0; i < n; i++) trail.add(i, 0, 0, 0, 0, 1, 0, i % 2 === 0 ? 0 : 1, atS);
};

describe('the footprint trail (P13.8)', () => {
  it('overwrites the oldest print at the cap', () => {
    const trail = createFootprintTrail(8, FADE, 4);
    lay(trail, 6);
    expect(trail.count).toBe(4);
    expect(trail.added).toBe(6);
    const v = createFootprintView();
    const xs = [0, 1, 2, 3].map((i) => trail.read(i, v).x);
    expect(xs).toEqual([2, 3, 4, 5]);
  });

  it('reads oldest first across the ring wrap, without losing a field', () => {
    const trail = createFootprintTrail(3, FADE);
    for (let i = 0; i < 5; i++)
      trail.add(i, 10 + i, 20 + i, 0.5, 0.1, 0.9, 0.2, RIGHT_FOOT, i, 0.7);
    const v = createFootprintView();
    trail.read(0, v);
    expect(v).toMatchObject({ x: 2, y: 12, z: 22, yawRad: 0.5, foot: RIGHT_FOOT, atS: 2 });
    expect(v.nx).toBeCloseTo(0.1);
    expect(v.strength).toBeCloseTo(0.7);
    expect(trail.read(2, v).x).toBe(4);
  });

  it('fades in, holds, fades out, then is gone', () => {
    expect(footprintLifeS(FADE)).toBe(15);
    expect(footprintFade(-1, FADE)).toBe(0);
    expect(footprintFade(0, FADE)).toBe(0);
    expect(footprintFade(0.5, FADE)).toBeCloseTo(0.5);
    expect(footprintFade(1, FADE)).toBe(1);
    expect(footprintFade(11, FADE)).toBe(1);
    expect(footprintFade(13, FADE)).toBeCloseTo(0.5);
    expect(footprintFade(15, FADE)).toBe(0);
    expect(footprintFade(100, FADE)).toBe(0);
  });

  it('expires prints past their life, oldest first, and bumps its version', () => {
    const trail = createFootprintTrail(8, FADE);
    lay(trail, 2, 0);
    lay(trail, 3, 5);
    const before = trail.version;
    expect(trail.expire(14.9)).toBe(0);
    expect(trail.version).toBe(before);
    expect(trail.expire(15)).toBe(2);
    expect(trail.count).toBe(3);
    expect(trail.version).toBeGreaterThan(before);
    expect(trail.fadeAt(0, 18)).toBeCloseTo(0.5);
    expect(trail.expire(20)).toBe(3);
    expect(trail.count).toBe(0);
  });

  it('keeps the newest prints when the cap drops (a lower tier), and grows back to capacity', () => {
    const trail = createFootprintTrail(8, FADE, 6);
    lay(trail, 9);
    trail.setCap(3);
    expect(trail.cap).toBe(3);
    const v = createFootprintView();
    expect([0, 1, 2].map((i) => trail.read(i, v).x)).toEqual([6, 7, 8]);
    trail.setCap(100);
    expect(trail.cap).toBe(8);
    lay(trail, 2);
    expect(trail.count).toBe(5);
    trail.clear();
    expect(trail.count).toBe(0);
  });

  it('gives each print a different seed in [0, 1)', () => {
    const trail = createFootprintTrail(4, FADE);
    lay(trail, 4);
    const v = createFootprintView();
    const seeds = [0, 1, 2, 3].map((i) => trail.read(i, v).seed);
    expect(new Set(seeds).size).toBe(4);
    for (const s of seeds) expect(s >= 0 && s < 1).toBe(true);
  });

  it('caps every tier within the tuning and rises with the tier', () => {
    const caps = QUALITY_TIERS.map((t) => FOOTPRINTS_TUNING.capByTier[t]);
    for (let i = 1; i < caps.length; i++) expect(caps[i]).toBeGreaterThan(caps[i - 1] ?? 0);
  });
});

describe('her stride (GDD §8.1: the prints point backward)', () => {
  const out = { x: 0, z: 0, yawRad: 0 };

  it('points the toes opposite to her travel', () => {
    // Walking north (+z): the travel yaw faces +z, the print faces −z.
    const travel = yawAlong(0, 1);
    placeFoot(0, 0, travel, LEFT_FOOT, 0.1, out);
    const toeX = -Math.sin(out.yawRad);
    const toeZ = -Math.cos(out.yawRad);
    expect(toeX).toBeCloseTo(0);
    expect(toeZ).toBeCloseTo(-1);
    for (const yaw of [-3, -1, 0, 0.5, 2, 3.1]) {
      placeFoot(0, 0, yaw, RIGHT_FOOT, 0.1, out);
      expect(Math.cos(out.yawRad - yaw)).toBeCloseTo(-1);
      expect(out.yawRad).toBeGreaterThan(-Math.PI);
      expect(out.yawRad).toBeLessThanOrEqual(Math.PI);
    }
  });

  it('lays the left foot left of her line and the right foot right of it', () => {
    // Facing −z (yaw 0), her left is −x.
    placeFoot(5, 5, 0, LEFT_FOOT, 0.1, out);
    expect(out.x).toBeCloseTo(4.9);
    expect(out.z).toBeCloseTo(5);
    placeFoot(5, 5, 0, RIGHT_FOOT, 0.1, out);
    expect(out.x).toBeCloseTo(5.1);
    // Facing +x (yaw −π/2), her left is −z.
    placeFoot(0, 0, yawAlong(1, 0), LEFT_FOOT, 0.1, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.z).toBeCloseTo(-0.1);
  });

  it('steps longer the faster she goes, within its bounds', () => {
    const s = FOOTPRINTS_TUNING.step;
    expect(stepLength(0, s)).toBe(s.minM);
    expect(stepLength(1.4, s)).toBeCloseTo(0.738);
    expect(stepLength(5.8, s)).toBeGreaterThan(stepLength(1.4, s));
    expect(stepLength(50, s)).toBe(s.maxM);
  });

  it('wraps angles into (−π, π]', () => {
    expect(wrapAngle(Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(0.25)).toBeCloseTo(0.25);
    expect(wrapAngle(-0.25 - 4 * Math.PI)).toBeCloseTo(-0.25);
  });
});
