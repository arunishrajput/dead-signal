import { describe, expect, it } from 'vitest';
import { poissonDisk } from './poisson';
import { createRng } from './rng';

function minDistance(points: Float32Array): number {
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i += 2) {
    for (let j = i + 2; j < points.length; j += 2) {
      const d = Math.hypot(
        (points[i] ?? 0) - (points[j] ?? 0),
        (points[i + 1] ?? 0) - (points[j + 1] ?? 0),
      );
      if (d < min) min = d;
    }
  }
  return min;
}

describe('Poisson-disk sampling', () => {
  const opts = { width: 40, height: 30, radius: 2 };

  it('is deterministic for a seed', () => {
    expect(poissonDisk(createRng('trees'), opts)).toEqual(poissonDisk(createRng('trees'), opts));
    expect(poissonDisk(createRng('trees'), opts)).not.toEqual(
      poissonDisk(createRng('rocks'), opts),
    );
  });

  it('keeps every pair at least the radius apart, inside the area, and fills it', () => {
    const pts = poissonDisk(createRng('spacing'), opts);
    expect(minDistance(pts)).toBeGreaterThanOrEqual(2 - 1e-4);
    for (let i = 0; i < pts.length; i += 2) {
      expect((pts[i] ?? -1) >= 0 && (pts[i] ?? 99) < 40).toBe(true);
      expect((pts[i + 1] ?? -1) >= 0 && (pts[i + 1] ?? 99) < 30).toBe(true);
    }
    // Maximal Bridson packings reach roughly 0.6–0.7 of the hexagonal limit (area / (r²·√3/2)).
    const count = pts.length / 2;
    const hexLimit = (40 * 30) / (2 * 2 * (Math.sqrt(3) / 2));
    expect(count / hexLimit).toBeGreaterThan(0.5);
  });

  it('respects a density mask', () => {
    const pts = poissonDisk(createRng('mask'), { ...opts, accept: (x) => x < 20 });
    expect(pts.length).toBeGreaterThan(0);
    for (let i = 0; i < pts.length; i += 2) expect(pts[i] ?? 99).toBeLessThan(20);
    expect(poissonDisk(createRng('mask'), { ...opts, accept: () => false })).toHaveLength(0);
  });

  it('wraps: points stay the radius apart across the edges, so the tile repeats seamlessly', () => {
    const tile = { width: 32, height: 32, radius: 2.5, wrap: true };
    const pts = poissonDisk(createRng('tile'), tile);
    let min = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pts.length; i += 2) {
      for (let j = i + 2; j < pts.length; j += 2) {
        let dx = Math.abs((pts[i] ?? 0) - (pts[j] ?? 0));
        let dy = Math.abs((pts[i + 1] ?? 0) - (pts[j + 1] ?? 0));
        dx = Math.min(dx, tile.width - dx);
        dy = Math.min(dy, tile.height - dy);
        min = Math.min(min, Math.hypot(dx, dy));
      }
    }
    expect(min).toBeGreaterThanOrEqual(tile.radius - 1e-4);
    // Filled about as densely as Bridson manages (roughly half the hexagonal packing).
    const packing = (tile.width * tile.height) / ((tile.radius * tile.radius * Math.sqrt(3)) / 2);
    expect(pts.length / 2).toBeGreaterThan(packing * 0.45);
  });

  it('returns nothing for an empty area', () => {
    expect(poissonDisk(createRng('x'), { width: 0, height: 10, radius: 1 })).toHaveLength(0);
  });
});
