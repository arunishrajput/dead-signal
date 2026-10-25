import { describe, expect, it } from 'vitest';
import { createRng } from './rng';
import type { SegmentInput } from './segment-grid';
import { buildSegmentGrid, createNearestByOwner, nearestByOwner } from './segment-grid';

/** Brute force: per owner, the nearest segment within its reach. */
function bruteForce(segments: readonly SegmentInput[], owners: number, x: number, z: number) {
  const best = Array.from({ length: owners }, () => ({ d2: Number.POSITIVE_INFINITY, v: 0 }));
  for (const s of segments) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / len2)) : 0;
    const d2 = (x - (s.ax + t * dx)) ** 2 + (z - (s.az + t * dz)) ** 2;
    const b = best[s.owner];
    if (b && d2 < b.d2 && d2 <= s.reachM * s.reachM) {
      b.d2 = d2;
      b.v = s.va + t * (s.vb - s.va);
    }
  }
  return best;
}

describe('segment grid', () => {
  const rng = createRng('segment-grid-test');
  const segments: SegmentInput[] = [];
  for (let owner = 0; owner < 3; owner++) {
    let x = rng.range(-400, 400);
    let z = rng.range(-400, 400);
    for (let k = 0; k < 40; k++) {
      const nx = x + rng.range(-30, 30);
      const nz = z + rng.range(-30, 30);
      segments.push({ ax: x, az: z, bx: nx, bz: nz, va: k, vb: k + 1, owner, reachM: 60 });
      x = nx;
      z = nz;
    }
  }
  const grid = buildSegmentGrid(segments, 512, 32);
  const out = createNearestByOwner(3);

  it('matches a brute-force search within every feature’s reach', () => {
    for (let i = 0; i < 2000; i++) {
      const x = rng.range(-500, 500);
      const z = rng.range(-500, 500);
      nearestByOwner(grid, x, z, out);
      const expected = bruteForce(segments, 3, x, z);
      expected.forEach((e, owner) => {
        if (!Number.isFinite(e.d2)) return;
        expect(out.distance2[owner]).toBeCloseTo(e.d2, 6);
        expect(out.value[owner]).toBeCloseTo(e.v, 6);
      });
    }
  });

  it('reports nothing outside the grid', () => {
    nearestByOwner(grid, 9999, 0, out);
    expect(Array.from(out.distance2).every((d) => d === Number.POSITIVE_INFINITY)).toBe(true);
  });
});
