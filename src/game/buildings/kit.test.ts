import { KIT } from '@content/buildings/kit';
import { KitPieceSpecSchema } from '@content/schemas/kit.schema';
import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { KitCollider, KitGeometry, KitPiece } from './kit';
import { buildKitPiece, doorLeafGeometry, onWallFace, pieceTriangles } from './kit';

const TRIANGLE_BUDGET = 500;
const catalogue = Object.entries(KIT.catalogue);

const _p = new Vector3();
const _q = new Quaternion();

/** Whether a piece-frame point lies inside a (possibly rotated) collider box. */
function inside(c: KitCollider, x: number, y: number, z: number): boolean {
  _p.set(x - c.center[0], y - c.center[1], z - c.center[2]);
  if (c.rotation) _p.applyQuaternion(_q.fromArray(c.rotation).invert());
  return (
    Math.abs(_p.x) <= c.half[0] + 1e-6 &&
    Math.abs(_p.y) <= c.half[1] + 1e-6 &&
    Math.abs(_p.z) <= c.half[2] + 1e-6
  );
}
const inAny = (piece: KitPiece, x: number, y: number, z: number): boolean =>
  piece.colliders.some((c) => inside(c, x, y, z));

/** Every triangle of a geometry as three corners and its first vertex's normal. */
function* triangles(g: KitGeometry) {
  const v = (i: number) => new Vector3().fromArray(g.positions, i * 3);
  for (let k = 0; k < g.indices.length; k += 3) {
    const [a = 0, b = 0, c = 0] = [g.indices[k], g.indices[k + 1], g.indices[k + 2]];
    yield { a: v(a), b: v(b), c: v(c), n: new Vector3().fromArray(g.normals, a * 3) };
  }
}

/** Whether any outside-facing (−z) triangle of `g` covers the point (x, y) of the wall plane. */
function outsideFaceCovers(g: KitGeometry, x: number, y: number): boolean {
  for (const { a, b, c, n } of triangles(g)) {
    if (n.z > -0.99) continue;
    const s = (p: Vector3, q: Vector3) => (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    const d1 = s(a, b);
    const d2 = s(b, c);
    const d3 = s(c, a);
    const neg = d1 < 0 || d2 < 0 || d3 < 0;
    const pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

describe('the kit catalogue', () => {
  it('validates every catalogue spec', () => {
    for (const [name, spec] of catalogue) {
      expect(KitPieceSpecSchema.safeParse(spec).success, name).toBe(true);
    }
    // One entry per piece kind at least.
    const kinds = new Set(catalogue.map(([, s]) => s.kind));
    expect([...kinds].sort()).toEqual(
      ['awning', 'balcony', 'pillar', 'roof', 'shutter', 'slab', 'stairs', 'wall'].sort(),
    );
  });

  it.each(catalogue)('builds %s within the triangle budget', (_, spec) => {
    const piece = buildKitPiece(spec);
    const tris = pieceTriangles(piece);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(TRIANGLE_BUDGET);
  });

  it.each(catalogue)('builds %s finite, with exposure in [0, 1] and colliders', (_, spec) => {
    const piece = buildKitPiece(spec);
    expect(piece.colliders.length).toBeGreaterThan(0);
    for (const g of Object.values(piece.parts)) {
      const vertices = g.positions.length / 3;
      expect(g.normals.length).toBe(vertices * 3);
      expect(g.uvs.length).toBe(vertices * 2);
      expect(g.exposure.length).toBe(vertices);
      for (const arr of [g.positions, g.normals, g.uvs, g.exposure]) {
        expect(arr.every(Number.isFinite)).toBe(true);
      }
      expect(g.exposure.every((e) => e >= 0 && e <= 1)).toBe(true);
      expect(Math.max(...g.indices)).toBeLessThan(vertices);
      for (let i = 0; i < vertices; i++) {
        const n = Math.hypot(
          g.normals[i * 3] ?? 0,
          g.normals[i * 3 + 1] ?? 0,
          g.normals[i * 3 + 2] ?? 0,
        );
        expect(n).toBeCloseTo(1, 4);
      }
    }
    for (const c of piece.colliders) {
      expect([...c.center, ...c.half].every(Number.isFinite)).toBe(true);
      expect(Math.min(...c.half)).toBeGreaterThan(0);
    }
  });

  it.each(catalogue)('winds every triangle of %s to face its normal', (_, spec) => {
    const piece = buildKitPiece(spec);
    for (const [slot, g] of Object.entries(piece.parts)) {
      for (const { a, b, c, n } of triangles(g)) {
        const cross = b.clone().sub(a).cross(c.clone().sub(a));
        if (cross.length() < 1e-9) continue;
        expect(cross.normalize().dot(n), slot).toBeGreaterThan(0.99);
      }
    }
  });
});

describe('walls', () => {
  const t = KIT.dims.wallM;

  it('faces outward: the outside face towards −z, the inside towards +z', () => {
    const wall = buildKitPiece({ kind: 'wall', width: 3 });
    const paint = wall.parts.paint;
    if (!paint) throw new Error('no paint');
    for (const { a, n } of triangles(paint)) {
      if (Math.abs(a.z + t / 2) < 1e-6 && Math.abs(n.z) > 0.99) expect(n.z).toBe(-1);
      if (Math.abs(a.z - t / 2) < 1e-6 && Math.abs(n.z) > 0.99) expect(n.z).toBe(1);
    }
  });

  it('reports a door where it is cut, leaves no face and no collider in it', () => {
    const wall = buildKitPiece(KIT.catalogue['wall-door'] ?? { kind: 'wall', width: 1 });
    expect(wall.openings).toHaveLength(1);
    const [door] = wall.openings;
    expect(door?.kind).toBe('door');
    expect(door?.center[0]).toBeCloseTo(1.5);
    expect(door?.center[1]).toBeCloseTo(KIT.dims.door.height / 2);
    expect(door?.width).toBeCloseTo(1);
    expect(door?.height).toBeCloseTo(KIT.dims.door.height);
    expect(door?.outward).toEqual([0, 0, -1]);
    const paint = wall.parts.paint;
    if (!paint) throw new Error('no paint');
    // The middle of the door: no face, no collider through the whole thickness.
    expect(outsideFaceCovers(paint, 1.5, 1)).toBe(false);
    for (const z of [-t / 2, 0, t / 2]) {
      for (const [x, y] of [
        [1.5, 1],
        [1.1, 0.1],
        [1.9, 2],
      ] as const) {
        expect(inAny(wall, x, y, z), `${x}, ${y}, ${z}`).toBe(false);
      }
    }
    // The wall beside and above the door is solid.
    expect(outsideFaceCovers(paint, 0.5, 1)).toBe(true);
    expect(inAny(wall, 0.5, 1, 0)).toBe(true);
    expect(inAny(wall, 2.5, 2.9, 0)).toBe(true);
    expect(inAny(wall, 1.5, 2.5, 0)).toBe(true);
  });

  it('cuts windows on their sill; an open, unglazed window has no collider', () => {
    const wall = buildKitPiece({
      kind: 'wall',
      width: 4,
      openings: [
        { kind: 'window', x: 0.5, width: 1, glass: false },
        { kind: 'window', x: 2.5, width: 1, bars: true },
      ],
    });
    const { sill, height } = KIT.dims.window;
    expect(wall.openings.map((o) => o.center[1])).toEqual([sill + height / 2, sill + height / 2]);
    const paint = wall.parts.paint;
    if (!paint) throw new Error('no paint');
    expect(outsideFaceCovers(paint, 1, sill + 0.5)).toBe(false);
    expect(outsideFaceCovers(paint, 1, sill - 0.2)).toBe(true);
    expect(inAny(wall, 1, sill + 0.5, 0)).toBe(false);
    expect(inAny(wall, 1, sill - 0.2, 0)).toBe(true);
    // Bars stop the player.
    expect(inAny(wall, 3, sill + 0.5, -t / 2)).toBe(true);
    expect(wall.parts.metal).toBeDefined();
    expect(wall.parts.glass).toBeDefined();
  });

  it('extends and shortens its ends for corners', () => {
    const long = buildKitPiece({ kind: 'wall', width: 4, extendStart: t / 2, extendEnd: t / 2 });
    const short = buildKitPiece({ kind: 'wall', width: 4, extendStart: -t / 2, extendEnd: -t / 2 });
    const xs = (p: KitPiece) =>
      Array.from(p.parts.paint?.positions ?? []).filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs(long))).toBeCloseTo(-t / 2);
    expect(Math.max(...xs(long))).toBeCloseTo(4 + t / 2);
    expect(Math.min(...xs(short))).toBeCloseTo(t / 2);
    expect(Math.max(...xs(short))).toBeCloseTo(4 - t / 2);
  });

  it('refuses openings past its end, taller than it, or overlapping', () => {
    expect(() =>
      buildKitPiece({ kind: 'wall', width: 2, openings: [{ kind: 'door', x: 1.5, width: 1 }] }),
    ).toThrow(/past/);
    expect(() =>
      buildKitPiece({
        kind: 'wall',
        width: 2,
        height: 2,
        openings: [{ kind: 'door', x: 0, width: 1 }],
      }),
    ).toThrow(/taller/);
    expect(() =>
      buildKitPiece({
        kind: 'wall',
        width: 4,
        openings: [
          { kind: 'door', x: 0.5, width: 1 },
          { kind: 'window', x: 1, width: 1 },
        ],
      }),
    ).toThrow(/overlap/);
  });

  it('keeps indoor faces dry and outdoor faces exposed', () => {
    const wall = buildKitPiece({ kind: 'wall', width: 3, plinth: true });
    const paint = wall.parts.paint;
    if (!paint) throw new Error('no paint');
    for (let i = 0; i < paint.exposure.length; i++) {
      const nz = paint.normals[i * 3 + 2] ?? 0;
      if (nz > 0.99) expect(paint.exposure[i]).toBe(0);
      if (nz < -0.99) expect(paint.exposure[i]).toBe(1);
    }
    expect(wall.parts.masonry?.exposure.every((e) => e === 1)).toBe(true);
  });
});

describe('other pieces', () => {
  it('stairs climb from the floor to the rise along +z, ramped for the controller', () => {
    const stairs = buildKitPiece({ kind: 'stairs', width: 1, rise: 3, run: 4.5 });
    const ys = Array.from(stairs.parts.concrete?.positions ?? []).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(3);
    const ramp = stairs.colliders.find((c) => c.rotation);
    expect(ramp).toBeDefined();
    // The ramp holds the middle of each step and reaches the top floor.
    expect(inAny(stairs, 0.5, 1.4, 2.2)).toBe(true);
    expect(inAny(stairs, 0.5, 2.95, 4.4)).toBe(true);
    expect(inAny(stairs, 0.5, 3.2, 4.4)).toBe(false);
  });

  it('pitched roofs rise to a ridge over the middle and overhang the walls', () => {
    const roof = buildKitPiece({ kind: 'roof', style: 'slate', width: 6, depth: 4 });
    const pos = roof.parts.slate?.positions ?? new Float32Array();
    const ys = Array.from(pos).filter((_, i) => i % 3 === 1);
    const zs = Array.from(pos).filter((_, i) => i % 3 === 2);
    const pitch = (KIT.dims.roof.slatePitchDeg * Math.PI) / 180;
    expect(Math.max(...ys)).toBeGreaterThan(2 * Math.tan(pitch));
    expect(Math.min(...zs)).toBeLessThan(-KIT.dims.roof.overhangM + 0.01);
    expect(Math.max(...zs)).toBeGreaterThan(4 + KIT.dims.roof.overhangM - 0.01);
    expect(roof.colliders.filter((c) => c.rotation)).toHaveLength(2);
    expect(roof.parts.paint).toBeDefined();
    expect(() =>
      buildKitPiece({ kind: 'roof', style: 'rcc', shape: 'gable', width: 4, depth: 4 }),
    ).toThrow();
  });

  it('a flat RCC roof has a parapet round it', () => {
    const roof = buildKitPiece({ kind: 'roof', style: 'rcc', width: 6, depth: 4 });
    const top = KIT.dims.slabM + KIT.dims.parapet.heightM;
    expect(inAny(roof, 3, top - 0.1, -KIT.dims.wallM / 2 + 0.05)).toBe(true);
    expect(inAny(roof, 3, top - 0.1, 2)).toBe(false);
    expect(inAny(roof, 3, KIT.dims.slabM / 2, 2)).toBe(true);
  });

  it('a half-open rolling shutter hangs from the box to half height', () => {
    const shutter = buildKitPiece({ kind: 'shutter', width: 3, height: 2.4, open: 0.5 });
    expect(inAny(shutter, 1.5, 1.8, -0.03)).toBe(true);
    expect(inAny(shutter, 1.5, 0.6, -0.03)).toBe(false);
    expect(shutter.parts.tin?.uvTurn).toBe(true);
  });

  it('a door leaf hangs from x = 0 with its outside towards −z', () => {
    const leaf = doorLeafGeometry(0.86, 2.03);
    const xs = Array.from(leaf.positions).filter((_, i) => i % 3 === 0);
    const ys = Array.from(leaf.positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...xs)).toBeCloseTo(0);
    expect(Math.max(...xs)).toBeCloseTo(0.86);
    expect(Math.max(...ys)).toBeCloseTo(2.03);
    expect(leaf.indices.length / 3).toBeLessThanOrEqual(TRIANGLE_BUDGET);
  });

  it('mounts a balcony on a wall face, sticking out of the outside', () => {
    const m = onWallFace(1, 3, 2);
    const out = new Vector3(0, 0, 1.2).applyMatrix4(m);
    expect(out.z).toBeLessThan(-KIT.dims.wallM / 2);
    const left = new Vector3(0, 0, 0).applyMatrix4(m);
    const right = new Vector3(2, 0, 0).applyMatrix4(m);
    expect([Math.min(left.x, right.x), Math.max(left.x, right.x)]).toEqual([1, 3]);
    expect(left.y).toBe(3);
  });
});
