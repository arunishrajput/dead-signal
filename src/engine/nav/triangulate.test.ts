import { describe, expect, it } from 'vitest';
import type { NavHeightfield } from './shapes';
import { createShapeSetBuilder, emptyShapeSet } from './shapes';
import type { NavTriangles } from './tile-gen';
import { hullTriangles, triangulateShapes } from './triangulate';

const SIDES = 8;

type V = [number, number, number];
const at = (t: NavTriangles, k: number): V => [
  t.positions[k * 3] ?? 0,
  t.positions[k * 3 + 1] ?? 0,
  t.positions[k * 3 + 2] ?? 0,
];

/** Each triangle's normal (navcat's (b − a) × (c − a)) and centroid. */
function faces(t: NavTriangles): { n: V; c: V }[] {
  const out: { n: V; c: V }[] = [];
  for (let i = 0; i < t.indices.length; i += 3) {
    const a = at(t, t.indices[i] ?? 0);
    const b = at(t, t.indices[i + 1] ?? 0);
    const c = at(t, t.indices[i + 2] ?? 0);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V = [
      (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
      (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
      (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
    ];
    out.push({
      n,
      c: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3],
    });
  }
  return out;
}

/** True when every face points away from `center`. */
function outward(t: NavTriangles, center: V): boolean {
  return faces(t).every(
    ({ n, c }) =>
      n[0] * (c[0] - center[0]) + n[1] * (c[1] - center[1]) + n[2] * (c[2] - center[2]) > 0,
  );
}

function bounds(t: NavTriangles): { min: V; max: V } {
  const min: V = [Infinity, Infinity, Infinity];
  const max: V = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = t.positions[i + a] ?? 0;
      min[a] = Math.min(min[a] ?? 0, v);
      max[a] = Math.max(max[a] ?? 0, v);
    }
  }
  return { min, max };
}

describe('triangulateShapes', () => {
  it('makes a box 8 corners and 12 outward triangles, turned by its rotation', () => {
    const b = createShapeSetBuilder();
    // 45° about y: (0, sin 22.5°, 0, cos 22.5°).
    const s = Math.sin(Math.PI / 8);
    const c = Math.cos(Math.PI / 8);
    b.box(10, 1, -5, 1, 1, 2, 0, s, 0, c);
    const t = triangulateShapes(b.take(), null, SIDES);
    expect(t.positions.length / 3).toBe(8);
    expect(t.indices.length / 3).toBe(12);
    expect(outward(t, [10, 1, -5])).toBe(true);
    // Turned 45°: its x extent is (1 + 2) / √2 either side.
    const { min, max } = bounds(t);
    expect(max[0] - min[0]).toBeCloseTo((2 * 3) / Math.SQRT2, 4);
    expect(min[1]).toBeCloseTo(0, 5);
    expect(max[1]).toBeCloseTo(2, 5);
    // The top two triangles face straight up.
    const up = faces(t).filter(
      ({ n }) => n[1] > 0 && Math.abs(n[0]) < 1e-6 && Math.abs(n[2]) < 1e-6,
    );
    expect(up).toHaveLength(2);
  });

  it('makes capsules, cylinders and balls coarse prisms round their axis, outward', () => {
    const b = createShapeSetBuilder();
    b.round('capsule', 0, 2, 0, 1, 0.3, 0, 0, 0, 1);
    const capsule = triangulateShapes(b.take(), null, SIDES);
    expect(capsule.positions.length / 3).toBe(SIDES * 2 + 2);
    expect(capsule.indices.length / 3).toBe(SIDES * 4);
    expect(outward(capsule, [0, 2, 0])).toBe(true);
    // A capsule's caps reach past its segment: 2 ± (1 + 0.3).
    expect(bounds(capsule).min[1]).toBeCloseTo(0.7, 5);
    expect(bounds(capsule).max[1]).toBeCloseTo(3.3, 5);

    // A cylinder lying along x (−90° about z) spans its half height along x.
    b.round('cylinder', 5, 1, 5, 2, 0.5, 0, 0, -Math.SQRT1_2, Math.SQRT1_2);
    const lying = triangulateShapes(b.take(), null, SIDES);
    expect(outward(lying, [5, 1, 5])).toBe(true);
    expect(bounds(lying).max[0] - bounds(lying).min[0]).toBeCloseTo(4, 4);
    expect(bounds(lying).max[1] - bounds(lying).min[1]).toBeCloseTo(1, 4);

    b.ball(0, 0.5, 0, 0.7);
    const ball = triangulateShapes(b.take(), null, SIDES);
    expect(outward(ball, [0, 0.5, 0])).toBe(true);
    expect(bounds(ball).min[1]).toBeCloseTo(-0.2, 5);
    expect(bounds(ball).max[1]).toBeCloseTo(1.2, 5);
  });

  it('lays a heightfield out as Rapier does: column-major, rows along z, its diagonal', () => {
    // 2 rows (z) × 3 columns (x) of cells: 3 × 4 heights; height = row + 10 × column.
    const nrows = 2;
    const ncols = 3;
    const heights = new Float32Array((nrows + 1) * (ncols + 1));
    for (let j = 0; j <= ncols; j++) {
      for (let i = 0; i <= nrows; i++) heights[i + j * (nrows + 1)] = i + 10 * j;
    }
    const field: NavHeightfield = {
      x: 100,
      y: 1,
      z: 50,
      nrows,
      ncols,
      scaleX: 6,
      scaleY: 0.1,
      scaleZ: 4,
      heights,
    };
    const t = triangulateShapes({ ...emptyShapeSet(), heightfields: [field] }, null, SIDES);
    expect(t.indices.length / 3).toBe(nrows * ncols * 2);
    // Every corner sits where Rapier puts it: x from 97, z from 48, 2 m cells.
    const found = new Map<string, number>();
    for (let k = 0; k < t.positions.length / 3; k++) {
      const [x, y, z] = at(t, k);
      found.set(`${x.toFixed(3)},${z.toFixed(3)}`, y);
    }
    for (let j = 0; j <= ncols; j++) {
      for (let i = 0; i <= nrows; i++) {
        const y = found.get(`${(97 + 2 * j).toFixed(3)},${(48 + 2 * i).toFixed(3)}`);
        expect(y).toBeCloseTo(1 + (i + 10 * j) * 0.1, 5);
      }
    }
    // Upward faces only, each cell split along its (+x corner, +z corner) diagonal.
    for (const { n } of faces(t)) expect(n[1]).toBeGreaterThan(0);
    const first = [at(t, t.indices[0] ?? 0), at(t, t.indices[1] ?? 0), at(t, t.indices[2] ?? 0)];
    expect(first.map((p) => [p[0], p[2]])).toEqual([
      [97, 48],
      [97, 50],
      [99, 48],
    ]);
  });

  it('keeps only the heightfield cells over the clip, and drops shapes that miss it', () => {
    const n = 64;
    const field: NavHeightfield = {
      x: 32,
      y: 0,
      z: 32,
      nrows: n,
      ncols: n,
      scaleX: 64,
      scaleY: 1,
      scaleZ: 64,
      heights: new Float32Array((n + 1) * (n + 1)),
    };
    const b = createShapeSetBuilder();
    b.heightfield(field);
    b.box(100, 0, 100, 1, 1, 1, 0, 0, 0, 1);
    b.box(10, 0, 10, 1, 1, 1, 0, 0, 0, 1);
    // A strip 1.25 m wide along the field's −x edge: two columns of cells (0–1 and 1–2 m).
    const t = triangulateShapes(b.take(), { x0: -1.25, z0: -1.25, x1: 1.25, z1: 65.25 }, SIDES);
    expect(t.indices.length / 3).toBe(2 * 64 * 2);
    const all = triangulateShapes(
      { ...emptyShapeSet(), heightfields: [field] },
      { x0: -1.25, z0: -1.25, x1: 65.25, z1: 65.25 },
      SIDES,
    );
    expect(all.indices.length / 3).toBe(n * n * 2);
  });
});

describe('hullTriangles', () => {
  it('wraps a ramp’s wedge (6 points) in outward faces', () => {
    // A 2 × 1 × 3 wedge: a vertical back at z = 3, sloping to the ground at z = 0.
    const points = new Float32Array([0, 0, 0, 2, 0, 0, 0, 0, 3, 2, 0, 3, 0, 1, 3, 2, 1, 3]);
    const t = hullTriangles(points);
    expect(t.indices.length / 3).toBeGreaterThanOrEqual(8);
    expect(outward(t, [1, 1 / 3, 2])).toBe(true);
    // The slope faces up and towards −z.
    const slope = faces(t).filter(({ n }) => n[1] > 0 && n[2] < 0);
    expect(slope.length).toBeGreaterThan(0);
  });

  it('wraps a cube’s corners, every face outward', () => {
    const p: number[] = [];
    for (let k = 0; k < 8; k++) p.push(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1);
    const t = hullTriangles(new Float32Array(p));
    expect(t.indices.length / 3).toBeGreaterThanOrEqual(12);
    expect(outward(t, [0, 0, 0])).toBe(true);
  });

  it('triangulates the hulls in a set with the rest', () => {
    const b = createShapeSetBuilder();
    b.hull(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0]));
    const t = triangulateShapes(b.take(), null, SIDES);
    expect(t.positions.length / 3).toBe(4);
    expect(t.indices.length / 3).toBe(4);
    expect(outward(t, [0.25, 0.25, 0.25])).toBe(true);
  });
});
