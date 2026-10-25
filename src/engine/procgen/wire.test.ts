import { describe, expect, it } from 'vitest';
import type { ProfilePoint } from './wire';
import { extrudeAlong, sagPoints, tubeAlong } from './wire';

const at = (a: Float32Array, i: number): [number, number, number] => [
  a[i * 3] ?? Number.NaN,
  a[i * 3 + 1] ?? Number.NaN,
  a[i * 3 + 2] ?? Number.NaN,
];

/** The geometric normal of triangle t (unnormalised). */
function faceNormal(pos: Float32Array, idx: Uint32Array, t: number): [number, number, number] {
  const [ax, ay, az] = at(pos, idx[t * 3] ?? 0);
  const [bx, by, bz] = at(pos, idx[t * 3 + 1] ?? 0);
  const [cx, cy, cz] = at(pos, idx[t * 3 + 2] ?? 0);
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

describe('sagPoints', () => {
  it('hangs from both ends with the sag at mid-span', () => {
    const p = sagPoints([0, 10, 0], [40, 12, 0], 1.2, 8);
    expect(p).toHaveLength(9 * 3);
    expect(at(p, 0)).toEqual([0, 10, 0]);
    expect(at(p, 8)).toEqual([40, 12, 0]);
    const [x, y] = at(p, 4);
    expect(x).toBe(20);
    expect(y).toBeCloseTo(11 - 1.2, 5);
    // Every point sits on or below the chord.
    for (let i = 0; i <= 8; i++) expect(at(p, i)[1]).toBeLessThanOrEqual(10 + (2 * i) / 8 + 1e-6);
  });
});

describe('tubeAlong', () => {
  const path = sagPoints([0, 8, 0], [30, 8, 10], 1, 6);
  const tube = tubeAlong(path, 3);

  it('rings each point with unit offsets square to the path', () => {
    expect(tube.centers).toHaveLength(7 * 3 * 3);
    for (let i = 0; i < 7; i++) {
      const prev = at(path, Math.max(0, i - 1));
      const next = at(path, Math.min(6, i + 1));
      const t = [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]];
      for (let k = 0; k < 3; k++) {
        const o = at(tube.offsets, i * 3 + k);
        expect(Math.hypot(...o)).toBeCloseTo(1, 5);
        expect(o[0] * (t[0] ?? 0) + o[1] * (t[1] ?? 0) + o[2] * (t[2] ?? 0)).toBeCloseTo(0, 4);
        expect(at(tube.centers, i * 3 + k)).toEqual(at(path, i));
      }
    }
  });

  it('winds every triangle outwards', () => {
    // Pushed out by the offsets, each face's normal points away from the axis.
    const pos = new Float32Array(tube.centers.length);
    for (let i = 0; i < pos.length; i++)
      pos[i] = (tube.centers[i] ?? 0) + (tube.offsets[i] ?? 0) * 0.1;
    for (let t = 0; t < tube.indices.length / 3; t++) {
      const n = faceNormal(pos, tube.indices, t);
      const o = at(tube.offsets, tube.indices[t * 3] ?? 0);
      expect(n[0] * o[0] + n[1] * o[1] + n[2] * o[2]).toBeGreaterThan(0);
    }
  });
});

describe('extrudeAlong', () => {
  // A path along +z with the profile's out axis towards −x; a W-like profile walked upwards.
  const points = new Float32Array([0, 0, 0, 0, 0, 2, 0, 0, 4]);
  const sides = new Float32Array([-1, 0, -1, 0, -1, 0]);
  const profile: ProfilePoint[] = [
    [0, 0],
    [0.05, 0.1],
    [0, 0.2],
    [0.05, 0.3],
  ];
  const e = extrudeAlong(points, sides, profile);

  it('places the profile at each point along its side and up', () => {
    expect(e.positions).toHaveLength(3 * 4 * 3);
    // Point 1, profile vertex 1: z = 2, x = −0.05, y = 0.1.
    const [x, y, z] = at(e.positions, 5);
    expect(x).toBeCloseTo(-0.05, 6);
    expect(y).toBeCloseTo(0.1, 6);
    expect(z).toBe(2);
    expect(e.uvs[5 * 2]).toBeCloseTo(2, 6);
    expect(e.uvs[3 * 2 + 1]).toBeCloseTo(3 * Math.hypot(0.05, 0.1), 5);
  });

  it('winds faces to agree with their normals', () => {
    for (let t = 0; t < e.indices.length / 3; t++) {
      const n = faceNormal(e.positions, e.indices, t);
      const v = e.indices[t * 3] ?? 0;
      const sn = at(e.normals, v);
      expect(n[0] * sn[0] + n[1] * sn[1] + n[2] * sn[2]).toBeGreaterThan(0);
    }
  });
});
