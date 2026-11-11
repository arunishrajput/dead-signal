import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { solveTwoBone } from './ik';

const a = new Vector3(0, 1, 0);
const forward = new Vector3(0, 0, 1);
const mid = new Vector3();
const end = new Vector3();

describe('solveTwoBone', () => {
  it('reaches a reachable target exactly, keeping both lengths', () => {
    const target = new Vector3(0.1, 0.25, 0.2);
    const reached = solveTwoBone(a, target, forward, 0.45, 0.47, 1, mid, end);
    expect(reached).toBe(true);
    expect(end.distanceTo(target)).toBeLessThan(1e-9);
    expect(mid.distanceTo(a)).toBeCloseTo(0.45, 9);
    expect(end.distanceTo(mid)).toBeCloseTo(0.47, 9);
  });

  it('clamps an unreachable target to full reach along the line to it', () => {
    const target = new Vector3(0, -2, 0);
    const reached = solveTwoBone(a, target, forward, 0.45, 0.47, 0.97, mid, end);
    expect(reached).toBe(false);
    expect(end.distanceTo(a)).toBeCloseTo((0.45 + 0.47) * 0.97, 9);
    expect(end.x).toBeCloseTo(0, 9);
    expect(end.z).toBeCloseTo(0, 9);
    expect(end.y).toBeLessThan(a.y);
    expect(mid.distanceTo(a)).toBeCloseTo(0.45, 9);
    expect(end.distanceTo(mid)).toBeCloseTo(0.47, 9);
  });

  it('folds no shorter than the difference of the lengths', () => {
    solveTwoBone(a, a.clone().add(new Vector3(0, -0.001, 0)), forward, 0.45, 0.3, 1, mid, end);
    expect(end.distanceTo(a)).toBeGreaterThanOrEqual(0.15);
    expect(end.distanceTo(mid)).toBeCloseTo(0.3, 9);
  });

  it('bends toward the pole, and the other way when the pole flips', () => {
    const target = new Vector3(0, 0.3, 0);
    solveTwoBone(a, target, forward, 0.45, 0.47, 1, mid, end);
    expect(mid.z).toBeGreaterThan(0.05);
    solveTwoBone(a, target, new Vector3(0, 0, -1), 0.45, 0.47, 1, mid, end);
    expect(mid.z).toBeLessThan(-0.05);
    // A pole with a component along the line bends the same as its perpendicular part.
    solveTwoBone(a, target, new Vector3(0, -5, 1), 0.45, 0.47, 1, mid, end);
    expect(mid.z).toBeGreaterThan(0.05);
    expect(mid.x).toBeCloseTo(0, 9);
  });

  it('still solves when the pole lies along the line', () => {
    solveTwoBone(a, new Vector3(0, 0.3, 0), new Vector3(0, -1, 0), 0.45, 0.47, 1, mid, end);
    expect(mid.distanceTo(a)).toBeCloseTo(0.45, 9);
    expect(end.y).toBeCloseTo(0.3, 9);
  });
});
