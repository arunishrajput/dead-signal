import { describe, expect, it } from 'vitest';
import type { ScentPoint } from './scent';
import { createScentTrail } from './scent';

const point = (): ScentPoint => ({ x: 0, y: 0, z: 0, tS: 0 });

/** A trail walked along +x at 1 m per sample, one sample every 0.5 s (2 Hz). */
function walked(capacity: number, samples: number) {
  const trail = createScentTrail(capacity);
  for (let i = 0; i < samples; i++) trail.push(i, 0.5, 0, i * 0.5);
  return trail;
}

describe('scent trail', () => {
  it('rejects a capacity that is not a positive integer', () => {
    expect(() => createScentTrail(0)).toThrow();
    expect(() => createScentTrail(2.5)).toThrow();
  });

  it('wraps around: holds the newest `capacity` points, the oldest overwritten', () => {
    const trail = walked(4, 10);
    expect(trail.length).toBe(4);
    const out = point();
    // The oldest left is sample 6 (x 6, t 3 s).
    expect(trail.next(Number.NEGATIVE_INFINITY, out)).toBe(true);
    expect(out).toEqual({ x: 6, y: 0.5, z: 0, tS: 3 });
  });

  it('keeps a fixed size however long it records', () => {
    const trail = walked(60, 10_000);
    expect(trail.length).toBe(60);
    const out = point();
    expect(trail.freshestNear(9999, 0, 0.1, 5000, 30, out)).toBe(true);
    expect(out.tS).toBe(4999.5);
  });

  it('finds the freshest point near a place', () => {
    const trail = createScentTrail(16);
    // The player passed (0, 0) at 1 s, walked off, and came back past it at 6 s.
    trail.push(0, 0, 0, 1);
    trail.push(5, 0, 0, 2);
    trail.push(10, 0, 0, 3);
    trail.push(5, 0, 1, 4);
    trail.push(1, 0, 1, 6);
    trail.push(-5, 0, 0, 7);
    const out = point();
    expect(trail.freshestNear(0, 0, 2, 7, 30, out)).toBe(true);
    expect(out).toEqual({ x: 1, y: 0, z: 1, tS: 6 });
    // Nothing near (20, 20).
    expect(trail.freshestNear(20, 20, 2, 7, 30, out)).toBe(false);
  });

  it('measures nearness on the ground plane, not in height', () => {
    const trail = createScentTrail(4);
    trail.push(0, 30, 0, 1);
    const out = point();
    expect(trail.freshestNear(0, 0, 1, 1, 30, out)).toBe(true);
  });

  it('ignores points older than maxAgeS (GDD §8.2: the last 30 s)', () => {
    const trail = createScentTrail(128);
    trail.push(0, 0, 0, 0);
    trail.push(50, 0, 0, 20);
    const out = point();
    expect(trail.freshestNear(0, 0, 2, 29, 30, out)).toBe(true);
    expect(trail.freshestNear(0, 0, 2, 31, 30, out)).toBe(false);
    // A fresher point further along is still found.
    expect(trail.freshestNear(50, 0, 2, 45, 30, out)).toBe(true);
    expect(out.tS).toBe(20);
  });

  it('follows the trail toward its head with next, false at the head', () => {
    const trail = walked(8, 5);
    const out = point();
    const visited: number[] = [];
    let t = Number.NEGATIVE_INFINITY;
    while (trail.next(t, out)) {
      visited.push(out.x);
      t = out.tS;
    }
    expect(visited).toEqual([0, 1, 2, 3, 4]);
    expect(trail.next(2, out)).toBe(false);
    // From the middle: the next point after t = 0.5 s is sample 2.
    expect(trail.next(0.5, out)).toBe(true);
    expect(out.x).toBe(2);
  });

  it('follows across the ring’s wrap', () => {
    const trail = walked(3, 7);
    const out = point();
    const visited: number[] = [];
    let t = Number.NEGATIVE_INFINITY;
    while (trail.next(t, out)) {
      visited.push(out.x);
      t = out.tS;
    }
    expect(visited).toEqual([4, 5, 6]);
  });

  it('starts over when time goes backwards (a load), and on clear', () => {
    const trail = walked(8, 5);
    trail.push(100, 0, 0, 1);
    expect(trail.length).toBe(1);
    const out = point();
    expect(trail.next(Number.NEGATIVE_INFINITY, out)).toBe(true);
    expect(out.x).toBe(100);
    trail.clear();
    expect(trail.length).toBe(0);
    expect(trail.next(Number.NEGATIVE_INFINITY, out)).toBe(false);
    expect(trail.freshestNear(100, 0, 5, 1, 30, out)).toBe(false);
  });

  it('leaves `out` alone when nothing is found', () => {
    const trail = createScentTrail(4);
    const out = { x: 7, y: 7, z: 7, tS: 7 };
    expect(trail.freshestNear(0, 0, 1, 0, 30, out)).toBe(false);
    expect(trail.next(0, out)).toBe(false);
    expect(out).toEqual({ x: 7, y: 7, z: 7, tS: 7 });
  });
});
