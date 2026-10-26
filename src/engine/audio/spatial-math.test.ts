import { describe, expect, it } from 'vitest';
import type { DistanceSettings } from './spatial-math';
import { approach, distanceGain, occlusionFilter, occlusionRayTarget } from './spatial-math';

describe('distanceGain', () => {
  const inverse: DistanceSettings = { model: 'inverse', refM: 2, maxM: 100, rolloff: 1 };

  it('is 1 up to the reference distance', () => {
    expect(distanceGain(inverse, 0)).toBe(1);
    expect(distanceGain(inverse, 2)).toBe(1);
  });

  it('follows the spec’s inverse law beyond it', () => {
    expect(distanceGain(inverse, 4)).toBeCloseTo(0.5);
    expect(distanceGain(inverse, 20)).toBeCloseTo(0.1);
  });

  it('falls linearly to silence at maxM', () => {
    const linear: DistanceSettings = { model: 'linear', refM: 10, maxM: 30, rolloff: 1 };
    expect(distanceGain(linear, 20)).toBeCloseTo(0.5);
    expect(distanceGain(linear, 50)).toBe(0);
  });

  it('decays exponentially', () => {
    const exp: DistanceSettings = { model: 'exponential', refM: 1, maxM: 100, rolloff: 2 };
    expect(distanceGain(exp, 10)).toBeCloseTo(0.01);
  });
});

describe('occlusionFilter', () => {
  const t = { openHz: 20000, closedHz: 500, closedGain: 0.4 };

  it('leaves a clear line untouched and muffles a blocked one', () => {
    expect(occlusionFilter(0, t)).toEqual({ cutoffHz: 20000, gain: 1 });
    const closed = occlusionFilter(1, t);
    expect(closed.cutoffHz).toBeCloseTo(500);
    expect(closed.gain).toBeCloseTo(0.4);
  });

  it('sweeps the cutoff geometrically', () => {
    expect(occlusionFilter(0.5, t).cutoffHz).toBeCloseTo(Math.sqrt(20000 * 500));
  });

  it('clamps out-of-range occlusion', () => {
    expect(occlusionFilter(2, t).cutoffHz).toBeCloseTo(500);
  });
});

describe('approach', () => {
  it('moves part of the way, independent of frame rate', () => {
    const one = approach(0, 1, 0.1, 0.1);
    let two = approach(0, 1, 0.1, 0.05);
    two = approach(two, 1, 0.1, 0.05);
    expect(one).toBeCloseTo(1 - Math.exp(-1));
    expect(two).toBeCloseTo(one);
  });
});

describe('occlusionRayTarget', () => {
  const out = { x: 0, y: 0, z: 0 };
  const listener = { x: 0, z: 0 };
  const source = { x: 0, y: 1, z: 10 };

  it('aims the first ray at the source', () => {
    occlusionRayTarget(listener, source, 0, 3, 0.5, out);
    expect(out).toEqual({ x: 0, y: 1, z: 10 });
  });

  it('spreads the others to either side, across the line of sight', () => {
    occlusionRayTarget(listener, source, 1, 3, 0.5, out);
    expect(out.x).toBeCloseTo(-0.5);
    expect(out.z).toBeCloseTo(10);
    occlusionRayTarget(listener, source, 2, 3, 0.5, out);
    expect(out.x).toBeCloseTo(0.5);
  });
});
