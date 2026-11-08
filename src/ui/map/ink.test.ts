import { describe, expect, it } from 'vitest';
import { hashSeed, inkPath, pencilRing, tremor } from './ink';

const STYLE = { stepU: 5, ampU: 2, waveU: 20 };

/** The path's points, parsed back. */
const points = (d: string): [number, number][] =>
  [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('hashSeed', () => {
  it('is stable and tells ids apart', () => {
    expect(hashSeed('road:highway')).toBe(hashSeed('road:highway'));
    expect(hashSeed('road:highway')).not.toBe(hashSeed('road:lane'));
  });
});

describe('tremor', () => {
  it('stays in [−1, 1] and moves smoothly', () => {
    let prev = tremor(7, 0);
    for (let t = 0.05; t < 40; t += 0.05) {
      const v = tremor(7, t);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.2);
      prev = v;
    }
  });
});

describe('inkPath', () => {
  const line = [
    [0, 0],
    [100, 0],
    [100, 60],
  ] as const;

  it('is the same stroke every time for a seed, another for another seed', () => {
    expect(inkPath(line, 3, STYLE)).toBe(inkPath(line, 3, STYLE));
    expect(inkPath(line, 3, STYLE)).not.toBe(inkPath(line, 4, STYLE));
  });

  it('keeps its ends where they were drawn and wanders no further than the amplitude', () => {
    const pts = points(inkPath(line, 11, STYLE));
    expect(pts[0]).toEqual([0, 0]);
    expect(pts.at(-1)).toEqual([100, 60]);
    for (const [x, y] of pts) {
      // Distance to the polyline: the first leg is y = 0, the second x = 100.
      const d = x <= 100 && y <= 0.5 ? Math.abs(y) : Math.min(Math.abs(y), Math.abs(x - 100));
      expect(d).toBeLessThanOrEqual(STYLE.ampU + 0.1);
    }
  });

  it('cuts each segment about every step', () => {
    expect(points(inkPath(line, 1, STYLE)).length).toBe(1 + 20 + 12);
  });

  it('draws nothing for no points', () => {
    expect(inkPath([], 1, STYLE)).toBe('');
  });
});

describe('pencilRing', () => {
  it('rings the centre near its radius and overruns its start', () => {
    const pts = points(pencilRing(50, 50, 20, 99));
    for (const [x, y] of pts) {
      const r = Math.hypot(x - 50, y - 50);
      expect(r).toBeGreaterThan(14);
      expect(r).toBeLessThan(23);
    }
    const first = pts[0] ?? [0, 0];
    const last = pts.at(-1) ?? [0, 0];
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThan(2);
  });
});
