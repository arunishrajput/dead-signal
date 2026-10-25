import { Matrix4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { toBufferGeometry } from './buffer-geometry';
import type { GeometryData } from './geometry';
import {
  chamferBox,
  cylinder,
  extrude,
  mergeGeometry,
  transformGeometry,
  triangleCount,
  uvBox,
} from './geometry';

/** Signed volume (divergence theorem): positive when every face winds outward. */
function signedVolume(g: GeometryData): number {
  let v = 0;
  const p = (i: number, c: number): number => g.positions[i * 3 + c] ?? 0;
  for (let t = 0; t < g.indices.length; t += 3) {
    const [a, b, c] = [g.indices[t] ?? 0, g.indices[t + 1] ?? 0, g.indices[t + 2] ?? 0];
    v +=
      p(a, 0) * (p(b, 1) * p(c, 2) - p(b, 2) * p(c, 1)) -
      p(a, 1) * (p(b, 0) * p(c, 2) - p(b, 2) * p(c, 0)) +
      p(a, 2) * (p(b, 0) * p(c, 1) - p(b, 1) * p(c, 0));
  }
  return v / 6;
}

function expectValid(g: GeometryData): void {
  const vertices = g.positions.length / 3;
  expect(g.normals.length).toBe(g.positions.length);
  expect(g.uvs.length).toBe(vertices * 2);
  expect(g.indices.length % 3).toBe(0);
  for (const i of g.indices) expect(i).toBeLessThan(vertices);
  for (let i = 0; i < g.normals.length; i += 3) {
    expect(Math.hypot(g.normals[i] ?? 0, g.normals[i + 1] ?? 0, g.normals[i + 2] ?? 0)).toBeCloseTo(
      1,
      5,
    );
  }
}

describe('geometry helpers', () => {
  it('builds a closed, outward box with world-scale UVs', () => {
    const box = uvBox({ size: [2, 3, 4], center: [1, 1.5, 0] });
    expectValid(box);
    expect(triangleCount(box)).toBe(12);
    expect(signedVolume(box)).toBeCloseTo(24, 5);
    // The +x face (4 m deep along z, 3 m tall) spans 4 × 3 UV units at 1 UV per metre.
    const faceSpan = (g: GeometryData): [number, number] => {
      const us: number[] = [];
      const vs: number[] = [];
      for (let v = 0; v < g.positions.length / 3; v++) {
        if ((g.normals[v * 3] ?? 0) > 0.99) {
          us.push(g.uvs[v * 2] ?? 0);
          vs.push(g.uvs[v * 2 + 1] ?? 0);
        }
      }
      return [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)];
    };
    expect(faceSpan(box)).toEqual([4, 3]);
    expect(faceSpan(uvBox({ size: [2, 3, 4], uvScaleM: 2 }))).toEqual([2, 1.5]);
  });

  it('chamfers every edge and corner and stays closed and outward', () => {
    const b = 0.1;
    const box = chamferBox({ size: [1, 1, 1], bevelM: b });
    expectValid(box);
    expect(triangleCount(box)).toBe(44);
    // The cube minus 12 edge prisms (b²/2 × the inner length) and, at each corner, the b³ corner
    // cube less the b³/6 tetrahedron the corner triangle keeps.
    const expected = 1 - 12 * (b * b * 0.5) * (1 - 2 * b) - 8 * ((5 * b * b * b) / 6);
    expect(signedVolume(box)).toBeCloseTo(expected, 6);
  });

  it('builds a tapered cylinder standing on the origin', () => {
    const c = cylinder({ radiusBottom: 0.15, radiusTop: 0.1, height: 8, radialSegments: 8 });
    expectValid(c);
    expect(triangleCount(c)).toBe(8 * 2 + 8 * 2);
    const ys = c.positions.filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBe(8);
    expect(signedVolume(c)).toBeGreaterThan(0);
    // An octagonal frustum is a little smaller than the round one.
    const round = (Math.PI * 8 * (0.15 ** 2 + 0.15 * 0.1 + 0.1 ** 2)) / 3;
    expect(signedVolume(c)).toBeGreaterThan(round * 0.85);
    expect(signedVolume(c)).toBeLessThan(round);
  });

  it('extrudes a footprint of either winding into a closed prism', () => {
    const lShape: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 1],
      [1, 1],
      [1, 3],
      [0, 3],
    ];
    for (const footprint of [lShape, [...lShape].reverse()]) {
      const prism = extrude(footprint, { heightM: 2.5 });
      expectValid(prism);
      // L area = 4 + 2 = 6 m² × 2.5 m.
      expect(signedVolume(prism)).toBeCloseTo(15, 5);
    }
    expect(() =>
      extrude(
        [
          [0, 0],
          [1, 0],
        ],
        { heightM: 1 },
      ),
    ).toThrow(/at least 3/);
  });

  it('merges and transforms without losing triangles or orientation', () => {
    const a = uvBox({ size: [1, 1, 1] });
    const moved = transformGeometry(a, new Matrix4().makeRotationY(0.7).setPosition(5, 0, 0));
    expectValid(moved);
    expect(signedVolume(moved)).toBeCloseTo(1, 5);
    const merged = mergeGeometry([a, moved, chamferBox({ size: [1, 1, 1], bevelM: 0.05 })]);
    expectValid(merged);
    expect(triangleCount(merged)).toBe(12 + 12 + 44);
    expect(merged.indices).toBeInstanceOf(Uint16Array);
  });

  it('is deterministic', () => {
    const make = () => chamferBox({ size: [0.6, 0.2, 2], bevelM: 0.02, center: [0, 0.1, 0] });
    expect(make()).toEqual(make());
  });

  it('wraps into three geometry with bounds', () => {
    const g = toBufferGeometry(uvBox({ size: [2, 2, 2] }));
    expect(g.getAttribute('position').count).toBe(24);
    expect(g.getIndex()?.count).toBe(36);
    expect(g.boundingSphere?.radius).toBeCloseTo(Math.sqrt(3), 5);
    g.dispose();
  });
});
