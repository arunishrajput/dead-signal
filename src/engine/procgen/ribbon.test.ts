import { describe, expect, it } from 'vitest';
import type { RibbonOptions, RibbonPiece } from './ribbon';
import { createRibbonBuilder } from './ribbon';
import { straightPolyline } from './spline';

const GRID = { halfExtentM: 128, chunkSizeM: 64 };
const OPTIONS: RibbonOptions = {
  halfWidthM: 3,
  marginM: 0.5,
  camberM: 0.1,
  liftM: 0.02,
  divisions: 2,
};

/** A line along +x at z = 10 from x = −100 to 100, every 2 m, rising 1 m per 10 m. */
function eastLine() {
  const points: [number, number][] = [];
  for (let x = -100; x <= 100; x += 2) points.push([x, 10]);
  const line = straightPolyline(points);
  const heights = Float64Array.from(points, ([x]) => x / 10);
  return { line, heights };
}

const vertexCount = (p: RibbonPiece): number => p.positions.length / 3;

describe('ribbons', () => {
  it('cuts a ribbon into one piece per chunk its strips run through', () => {
    const { line, heights } = eastLine();
    const builder = createRibbonBuilder(GRID);
    builder.add(line, heights, OPTIONS);
    const pieces = builder.build();
    // x from −100 to 100 crosses chunk columns 0..3 (−128, −64, 0, 64), all in row z = 10 → 2.
    expect(pieces.map((p) => [p.cx, p.cz])).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
    // 100 strips of 7 cross-section vertices, 12 triangles each.
    const triangles = pieces.reduce((n, p) => n + p.indices.length / 3, 0);
    expect(triangles).toBe(100 * 6 * 2);
    for (const p of pieces) {
      expect(p.uvs.length).toBe(vertexCount(p) * 2);
      expect(p.edges.length).toBe(vertexCount(p));
      expect(p.normals.length).toBe(p.positions.length);
    }
  });

  it('crowns the centre, lifts the edges and keeps the margins at edge height', () => {
    const { line, heights } = eastLine();
    const builder = createRibbonBuilder(GRID);
    builder.add(line, heights, OPTIONS);
    const piece = builder.build()[2];
    if (!piece) throw new Error('no piece');
    // The first cross-section: x = 0, height 0, offsets 3.5, 3, 1.5, 0, −1.5, −3, −3.5.
    const ys = Array.from({ length: 7 }, (_, j) => piece.positions[j * 3 + 1] ?? 0);
    expect(ys[0]).toBeCloseTo(0.02, 6);
    expect(ys[1]).toBeCloseTo(0.02, 6);
    expect(ys[2]).toBeCloseTo(0.07, 6);
    expect(ys[3]).toBeCloseTo(0.12, 6);
    expect(ys[6]).toBeCloseTo(0.02, 6);
    // Heading +x with y up, +z is on the right: the first vertex is the right margin.
    expect(piece.positions[2]).toBeCloseTo(13.5, 6);
    expect(piece.positions[6 * 3 + 2]).toBeCloseTo(6.5, 6);
    const edges = [-0.5, 0, 1.5, 3, 1.5, 0, -0.5];
    edges.forEach((e, j) => {
      expect(piece.edges[j]).toBeCloseTo(e, 6);
    });
    // uv: metres across (right positive), metres along.
    expect(piece.uvs[0]).toBeCloseTo(3.5, 6);
    expect(piece.uvs[1]).toBeCloseTo(100, 6);
  });

  it('faces every triangle up and tilts normals with the grade', () => {
    const { line, heights } = eastLine();
    const builder = createRibbonBuilder(GRID);
    builder.add(line, heights, OPTIONS);
    for (const piece of builder.build()) {
      const P = piece.positions;
      for (let t = 0; t < piece.indices.length; t += 3) {
        const [a, b, c] = [piece.indices[t], piece.indices[t + 1], piece.indices[t + 2]].map(
          (i) => (i ?? 0) * 3,
        ) as [number, number, number];
        const e1 = [0, 1, 2].map((k) => (P[b + k] ?? 0) - (P[a + k] ?? 0));
        const e2 = [0, 1, 2].map((k) => (P[c + k] ?? 0) - (P[a + k] ?? 0));
        const ny = (e1[2] ?? 0) * (e2[0] ?? 0) - (e1[0] ?? 0) * (e2[2] ?? 0);
        expect(ny).toBeGreaterThan(0);
      }
      // Rising to the east: normals lean west (−x). The margin vertex sits on the flat part.
      expect(piece.normals[0]).toBeLessThan(0);
      expect(piece.normals[1]).toBeGreaterThan(0.99);
    }
  });

  it('drops the strips `keep` rejects and restarts the run after a gap', () => {
    const { line, heights } = eastLine();
    const builder = createRibbonBuilder(GRID);
    // Drop strips 40–59 (x from −20 to 20): a gap across chunk columns 1 and 2.
    builder.add(line, heights, { ...OPTIONS, keep: (i) => i < 40 || i >= 60 });
    const pieces = builder.build();
    const triangles = pieces.reduce((n, p) => n + p.indices.length / 3, 0);
    expect(triangles).toBe(80 * 12);
    for (const p of pieces) {
      for (let v = 0; v < p.positions.length; v += 3) {
        const x = p.positions[v] ?? 0;
        expect(x <= -20 + 1e-9 || x >= 20 - 1e-9).toBe(true);
      }
    }
  });

  it('merges ribbons that share a chunk into one piece', () => {
    const { line, heights } = eastLine();
    const builder = createRibbonBuilder(GRID);
    builder.add(line, heights, OPTIONS);
    const north = straightPolyline([
      [10, -20],
      [10, 40],
    ]);
    builder.add(north, [0, 0], OPTIONS);
    const pieces = builder.build();
    // The north line's single strip has its midpoint at (10, 10): chunk (2, 2), which holds 32
    // strips of the east line (midpoints x = 1, 3, …, 63).
    const shared = pieces.find((p) => p.cx === 2 && p.cz === 2);
    expect(shared?.indices.length).toBe((32 + 1) * 12 * 3);
    expect(pieces.length).toBe(4);
  });
});
