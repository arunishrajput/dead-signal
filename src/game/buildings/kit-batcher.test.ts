import { KIT } from '@content/buildings/kit';
import type { BufferGeometry } from 'three/webgpu';
import { Matrix4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildKitPiece } from './kit';
import type { PlacedPiece } from './kit-batch';
import { batchKit } from './kit-batch';
import { createKitBatcher } from './kit-batcher';

const placed: PlacedPiece[] = [
  {
    piece: buildKitPiece(KIT.catalogue['wall-door-window'] ?? { kind: 'wall', width: 4 }),
    matrix: new Matrix4().makeTranslation(2, 0, -3).multiply(new Matrix4().makeRotationY(0.7)),
    paint: { color: '#86a9c2', peel: 0.3, inside: '#d0a2a4' },
    groundY: -0.5,
  },
  {
    piece: buildKitPiece({ kind: 'roof', style: 'slate', width: 5, depth: 4 }),
    matrix: new Matrix4().makeTranslation(0, 3, 0),
  },
  {
    piece: buildKitPiece({ kind: 'shutter', width: 3, height: 2.4, open: 0.4 }),
    matrix: new Matrix4().makeTranslation(-4, 0, 1).multiply(new Matrix4().makeRotationY(Math.PI)),
    paint: { color: '#9cc3a8', peel: 0.8 },
  },
  {
    piece: buildKitPiece(KIT.catalogue['balcony-wood'] ?? { kind: 'balcony', width: 3, depth: 1 }),
    matrix: new Matrix4().makeTranslation(1, 3, 2),
  },
];

const arrays = (g: BufferGeometry | undefined) => {
  if (!g) throw new Error('no geometry');
  const out: Record<string, number[]> = {};
  for (const name of ['position', 'normal', 'uv', 'exposure', 'paint', 'ground']) {
    out[name] = Array.from(g.getAttribute(name).array as Float32Array);
  }
  out.index = Array.from(g.getIndex()?.array ?? []);
  return out;
};

describe('createKitBatcher', () => {
  it('batches pieces added one at a time exactly as batchKit does all at once', () => {
    const whole = batchKit(placed);
    const batcher = createKitBatcher();
    for (const p of placed) batcher.add(p);
    const vertices = Object.values(whole).reduce((n, g) => n + g.getAttribute('position').count, 0);
    expect(batcher.vertices).toBe(vertices);
    const sliced = batcher.finish();
    expect(Object.keys(sliced)).toEqual(Object.keys(whole));
    for (const [slot, g] of Object.entries(whole)) {
      const s = sliced[slot as keyof typeof sliced];
      expect(arrays(s), slot).toEqual(arrays(g));
      expect(s?.getIndex()?.array.constructor).toBe(g.getIndex()?.array.constructor);
      expect(s?.name).toBe(g.name);
      expect(s?.boundingSphere?.radius).toBeCloseTo(g.boundingSphere?.radius ?? 0, 6);
    }
  });

  it('finishes slot by slot as it does in one go', () => {
    const whole = batchKit(placed);
    const batcher = createKitBatcher();
    for (const p of placed) batcher.add(p);
    expect(batcher.slots()).toEqual(Object.keys(whole));
    for (const slot of batcher.slots()) {
      expect(arrays(batcher.finishSlot(slot)), slot).toEqual(arrays(whole[slot]));
    }
    expect(batcher.slots()).toEqual([]);
    expect(batcher.finishSlot('paint')).toBeUndefined();
    expect(() => batcher.add(placed[0] as PlacedPiece)).toThrow(/finished/);
  });

  it('finishes a slot in steps of a few vertices as it does in one (P17)', () => {
    const whole = batchKit(placed);
    const batcher = createKitBatcher();
    for (const p of placed) batcher.add(p);
    const slot = batcher.slots()[0];
    if (!slot) throw new Error('no slot');
    const steps = batcher.finishSlotSteps(slot, 1);
    let yields = 0;
    let r = steps.next();
    while (!r.done) {
      yields++;
      r = steps.next();
    }
    // One step per piece in the slot, less the last.
    expect(yields).toBeGreaterThan(0);
    expect(arrays(r.value), slot).toEqual(arrays(whole[slot]));
    expect(r.value?.boundingSphere?.radius).toBeCloseTo(
      whole[slot]?.boundingSphere?.radius ?? 0,
      6,
    );
  });

  it('is spent once finished', () => {
    const batcher = createKitBatcher();
    batcher.add(placed[0] as PlacedPiece);
    batcher.finish();
    expect(() => batcher.finish()).toThrow(/finished/);
    expect(() => batcher.add(placed[0] as PlacedPiece)).toThrow(/finished/);
  });

  it('finishes empty when nothing was added', () => {
    expect(createKitBatcher().finish()).toEqual({});
  });
});
