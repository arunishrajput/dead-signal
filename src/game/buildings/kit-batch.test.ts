import { KIT } from '@content/buildings/kit';
import type { BufferGeometry } from 'three/webgpu';
import { Color, Matrix4, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildKitPiece } from './kit';
import { batchKit } from './kit-batch';

const wall = buildKitPiece({ kind: 'wall', width: 3, plinth: true });
const door = buildKitPiece(KIT.catalogue['wall-door'] ?? { kind: 'wall', width: 3 });
const tinRoof = buildKitPiece({ kind: 'roof', style: 'tin', shape: 'lean-to', width: 3, depth: 3 });
const shutter = buildKitPiece({ kind: 'shutter', width: 3, height: 2.4 });

const attr = (g: BufferGeometry | undefined, name: string) => {
  const a = g?.getAttribute(name);
  if (!a) throw new Error(`no ${name}`);
  return a;
};

/** UVs of every vertex at (x, y, z) facing (nx, ny, nz), as "u,v" strings. */
function uvsAt(g: BufferGeometry | undefined, at: readonly number[], facing: readonly number[]) {
  const p = attr(g, 'position');
  const n = attr(g, 'normal');
  const uv = attr(g, 'uv');
  const found = new Set<string>();
  for (let i = 0; i < p.count; i++) {
    const near =
      Math.hypot(p.getX(i) - (at[0] ?? 0), p.getY(i) - (at[1] ?? 0), p.getZ(i) - (at[2] ?? 0)) <
      1e-4;
    const same =
      n.getX(i) * (facing[0] ?? 0) + n.getY(i) * (facing[1] ?? 0) + n.getZ(i) * (facing[2] ?? 0) >
      0.999;
    if (near && same) found.add(`${uv.getX(i).toFixed(4)},${uv.getY(i).toFixed(4)}`);
  }
  return found;
}

describe('batchKit', () => {
  it('groups placed pieces by slot, one geometry each', () => {
    const batch = batchKit([
      { piece: door, matrix: new Matrix4() },
      { piece: tinRoof, matrix: new Matrix4().makeTranslation(0, 3, 0) },
      { piece: wall, matrix: new Matrix4().makeTranslation(3, 0, 0) },
    ]);
    expect(Object.keys(batch).sort()).toEqual(['masonry', 'paint', 'tin', 'wood'].sort());
    const paintVertices =
      (door.parts.paint?.exposure.length ?? 0) +
      (wall.parts.paint?.exposure.length ?? 0) +
      (tinRoof.parts.paint?.exposure.length ?? 0);
    expect(attr(batch.paint, 'position').count).toBe(paintVertices);
    const paintIndices =
      (door.parts.paint?.indices.length ?? 0) +
      (wall.parts.paint?.indices.length ?? 0) +
      (tinRoof.parts.paint?.indices.length ?? 0);
    expect(batch.paint?.getIndex()?.count).toBe(paintIndices);
  });

  it('gives every slot the same attributes, sized to its vertices', () => {
    const batch = batchKit([
      { piece: door, matrix: new Matrix4() },
      { piece: shutter, matrix: new Matrix4().makeTranslation(5, 0, 0) },
    ]);
    for (const g of Object.values(batch)) {
      const count = attr(g, 'position').count;
      const sizes = { position: 3, normal: 3, uv: 2, exposure: 1, paint: 4, ground: 1 };
      for (const [name, size] of Object.entries(sizes)) {
        expect(attr(g, name).itemSize, name).toBe(size);
        expect(attr(g, name).count, name).toBe(count);
        expect(Array.from(attr(g, name).array as Float32Array).every(Number.isFinite), name).toBe(
          true,
        );
      }
      const index = g.getIndex();
      expect(index?.array).toBeInstanceOf(Uint16Array);
      expect(Math.max(...Array.from(index?.array ?? []))).toBeLessThan(count);
      expect(g.boundingSphere?.radius).toBeGreaterThan(0);
    }
  });

  it('switches to 32-bit indices past 65 535 vertices', () => {
    const placed = Array.from({ length: 1200 }, (_, i) => ({
      piece: door,
      matrix: new Matrix4().makeTranslation((i % 40) * 3, 0, Math.floor(i / 40) * 6),
    }));
    const batch = batchKit(placed);
    const paint = batch.paint;
    expect(attr(paint, 'position').count).toBeGreaterThan(65535);
    expect(paint?.getIndex()?.array).toBeInstanceOf(Uint32Array);
    const index = paint?.getIndex()?.array ?? [];
    let max = 0;
    for (const i of index) max = Math.max(max, i);
    expect(max).toBe(attr(paint, 'position').count - 1);
  });

  it('runs textures on across two walls side by side, at any heading', () => {
    for (const yaw of [0, 0.5, Math.PI / 2, 2.2]) {
      const turn = new Matrix4().makeRotationY(yaw);
      const a = new Matrix4().makeTranslation(10, 0, -4).multiply(turn);
      const b = a.clone().multiply(new Matrix4().makeTranslation(3, 0, 0));
      const batch = batchKit([
        { piece: wall, matrix: a },
        { piece: wall, matrix: b },
      ]);
      // The shared edge of the outside faces, at the foot and the top.
      const out = new Vector3(0, 0, -1).transformDirection(a);
      for (const y of [0, KIT.dims.storeyM]) {
        const edge = new Vector3(3, y, -KIT.dims.wallM / 2).applyMatrix4(a);
        // Two vertices (one per wall) meet there with one UV between them.
        const found = uvsAt(batch.paint, edge.toArray(), out.toArray());
        expect(found.size, `yaw ${yaw}, y ${y}`).toBe(1);
      }
    }
  });

  it('writes linear paint and peel, the interior colour indoors, and height above ground', () => {
    const batch = batchKit([
      {
        piece: wall,
        matrix: new Matrix4().makeTranslation(0, 3, 0),
        paint: { color: '#86a9c2', peel: 0.4, inside: '#d0a2a4' },
        groundY: 0,
      },
    ]);
    const g = batch.paint;
    const paint = attr(g, 'paint');
    const exposure = attr(g, 'exposure');
    const ground = attr(g, 'ground');
    const position = attr(g, 'position');
    const outside = new Color('#86a9c2');
    const inside = new Color('#d0a2a4');
    for (let i = 0; i < paint.count; i++) {
      const c = exposure.getX(i) === 0 ? inside : outside;
      expect(paint.getX(i)).toBeCloseTo(c.r, 5);
      expect(paint.getY(i)).toBeCloseTo(c.g, 5);
      expect(paint.getZ(i)).toBeCloseTo(c.b, 5);
      expect(paint.getW(i)).toBeCloseTo(0.4, 6);
      expect(ground.getX(i)).toBeCloseTo(position.getY(i), 5);
    }
    // Without a ground, a piece weathers as if standing on it.
    const own = batchKit([{ piece: wall, matrix: new Matrix4().makeTranslation(0, 3, 0) }]);
    expect(Math.min(...Array.from(attr(own.paint, 'ground').array as Float32Array))).toBeCloseTo(
      0,
      5,
    );
  });

  it('turns the UVs of a turned geometry (the shutter slats run across)', () => {
    const batch = batchKit([{ piece: shutter, matrix: new Matrix4() }]);
    const tin = batch.tin;
    const uv = attr(tin, 'uv');
    const position = attr(tin, 'position');
    for (let i = 0; i < uv.count; i++) {
      // The curtain faces ±z: unturned, v would be the height; turned, u is.
      expect(uv.getX(i)).toBeCloseTo(position.getY(i), 5);
    }
  });
});
