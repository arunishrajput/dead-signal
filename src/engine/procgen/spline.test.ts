import { describe, expect, it } from 'vitest';
import type { PolylineHit, PolylinePoint } from './spline';
import { catmullRom, nearestOnPolyline, pointOnPolyline, straightPolyline } from './spline';

const hit = (): PolylineHit => ({ distanceM: 0, segment: 0, t: 0, s: 0 });

describe('catmullRom', () => {
  it('passes through every control point, in order', () => {
    const points = [
      [0, 0],
      [40, 10],
      [55, 60],
      [10, 90],
    ] as const;
    const line = catmullRom(points, 2);
    for (let i = 0; i < points.length; i++) {
      const k = Array.from(line.u).indexOf(i);
      expect(k, `control point ${i}`).toBeGreaterThanOrEqual(0);
      expect(line.x[k]).toBeCloseTo(points[i]?.[0] ?? 0, 9);
      expect(line.z[k]).toBeCloseTo(points[i]?.[1] ?? 0, 9);
    }
  });

  it('samples at about the requested spacing and measures arc length', () => {
    const line = catmullRom(
      [
        [0, 0],
        [100, 0],
        [200, 50],
      ],
      4,
    );
    for (let i = 1; i < line.count; i++) {
      const step = (line.s[i] ?? 0) - (line.s[i - 1] ?? 0);
      expect(step).toBeGreaterThan(1);
      expect(step).toBeLessThan(6);
    }
    expect(line.lengthM).toBeCloseTo(line.s[line.count - 1] ?? 0, 9);
    expect(line.lengthM).toBeGreaterThan(100 + Math.hypot(100, 50) - 1);
  });

  it('stays on the line for collinear points (no overshoot)', () => {
    const line = catmullRom(
      [
        [0, 0],
        [10, 0],
        [50, 0],
      ],
      1,
    );
    for (let i = 0; i < line.count; i++) {
      expect(line.z[i]).toBeCloseTo(0, 9);
      expect(line.x[i]).toBeGreaterThanOrEqual(-1e-9);
      expect(line.x[i]).toBeLessThanOrEqual(50 + 1e-9);
    }
  });

  it('survives repeated control points', () => {
    const line = catmullRom(
      [
        [0, 0],
        [0, 0],
        [10, 10],
      ],
      1,
    );
    expect(Array.from(line.x).every(Number.isFinite)).toBe(true);
  });

  it('needs two points', () => {
    expect(() => catmullRom([[0, 0]], 1)).toThrow();
  });
});

describe('nearestOnPolyline', () => {
  it('finds the closest point, its segment and arc length', () => {
    const line = straightPolyline([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    const out = nearestOnPolyline(line, 13, 4, hit());
    expect(out.segment).toBe(1);
    expect(out.distanceM).toBeCloseTo(3, 9);
    expect(out.t).toBeCloseTo(0.4, 9);
    expect(out.s).toBeCloseTo(14, 9);
  });

  it('clamps to the ends', () => {
    const line = straightPolyline([
      [0, 0],
      [10, 0],
    ]);
    const out = nearestOnPolyline(line, -3, 4, hit());
    expect(out.t).toBe(0);
    expect(out.distanceM).toBeCloseTo(5, 9);
  });
});

describe('pointOnPolyline', () => {
  it('walks the arc length, heading along each segment, clamped at the ends', () => {
    const line = straightPolyline([
      [0, 0],
      [10, 0],
      [10, 20],
    ]);
    const out: PolylinePoint = { x: 0, z: 0, dirX: 0, dirZ: 0 };
    expect(pointOnPolyline(line, 5, out)).toEqual({ x: 5, z: 0, dirX: 1, dirZ: 0 });
    expect(pointOnPolyline(line, 15, out)).toEqual({ x: 10, z: 5, dirX: 0, dirZ: 1 });
    expect(pointOnPolyline(line, -3, out)).toMatchObject({ x: 0, z: 0 });
    expect(pointOnPolyline(line, 99, out)).toMatchObject({ x: 10, z: 20 });
    // And back: the nearest point's arc length is where it came from.
    const hit: PolylineHit = { distanceM: 0, segment: 0, t: 0, s: 0 };
    pointOnPolyline(line, 22, out);
    expect(nearestOnPolyline(line, out.x, out.z, hit).s).toBeCloseTo(22, 9);
  });
});
