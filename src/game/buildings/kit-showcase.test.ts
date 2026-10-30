import { KIT } from '@content/buildings/kit';
import { KIT_LEVEL } from '@content/levels/kit';
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildKitPiece, pieceTriangles } from './kit';
import { batchKit } from './kit-batch';
import type { PlacedCollider } from './kit-colliders';
import { placeColliders } from './kit-colliders';
import { kitShowcase } from './kit-showcase';

const placed = kitShowcase(KIT_LEVEL.markers);
const colliders = placeColliders(placed);

const _p = new Vector3();
const _q = new Quaternion();
const inside = (c: PlacedCollider, x: number, y: number, z: number): boolean => {
  _p.set(x - c.center[0], y - c.center[1], z - c.center[2]);
  _p.applyQuaternion(_q.fromArray(c.rotation).invert());
  return Math.abs(_p.x) <= c.half[0] && Math.abs(_p.y) <= c.half[1] && Math.abs(_p.z) <= c.half[2];
};
const hit = (x: number, y: number, z: number) => colliders.filter((c) => inside(c, x, y, z));

describe('the kit showcase', () => {
  it('shows every catalogue piece and three samples, batched into one mesh per slot', () => {
    const catalogue = Object.keys(KIT.catalogue).length;
    expect(placed.length).toBeGreaterThan(catalogue + 3 * 4);
    const batch = batchKit(placed);
    expect(Object.keys(batch).length).toBe(8);
    const triangles = Object.values(batch).reduce((n, g) => n + (g.getIndex()?.count ?? 0) / 3, 0);
    expect(triangles).toBe(placed.reduce((n, p) => n + pieceTriangles(p.piece), 0));
  });

  it('places pieces with rigid matrices', () => {
    const s = new Vector3();
    for (const { matrix } of placed) {
      matrix.decompose(new Vector3(), new Quaternion(), s);
      expect(s.x).toBeCloseTo(1, 6);
      expect(s.y).toBeCloseTo(1, 6);
      expect(s.z).toBeCloseTo(1, 6);
    }
  });

  it('keeps each sample shell within the 20k-triangle building budget', () => {
    // Samples come first: house, shop, shack (kitShowcase's order).
    const rows = Object.keys(KIT.catalogue).length;
    const samples = placed.slice(0, placed.length - rows);
    const total = samples.reduce((n, p) => n + pieceTriangles(p.piece), 0);
    expect(total).toBeLessThan(3 * 20_000);
    expect(total).toBeGreaterThan(1000);
  });

  it('stops the player at the house’s side wall and lets them through its door', () => {
    const [hx = 0, , hz = 0] = KIT_LEVEL.markers.house ?? [];
    const [sx = 0, , sz = 0] = KIT_LEVEL.markers.houseSide ?? [];
    // The +x wall's centreline is at house x + 7; the test spot faces it from 1.5 m out.
    expect(sx).toBeCloseTo(hx + 7 + 1.5);
    expect(hit(hx + 7, 1, sz).length).toBeGreaterThan(0);
    expect(hit(hx + 7 + KIT.dims.wallM / 2 + 0.3, 1, sz)).toEqual([]);
    // The front door: house x + 7 − [3, 4] along the front wall at z + 5.
    expect(hit(hx + 3.5, 1, hz + 5)).toEqual([]);
    expect(hit(hx + 3.5, 1, hz + 5 - KIT.dims.wallM / 2)).toEqual([]);
  });

  it('roofs the house with sloped slate colliders', () => {
    const [hx = 0, , hz = 0] = KIT_LEVEL.markers.house ?? [];
    const pitch = (KIT.dims.roof.slatePitchDeg * Math.PI) / 180;
    // Two metres in from the back eaves line, just above the underside.
    const y = 2 * KIT.dims.storeyM + 2 * Math.tan(pitch) + 0.05;
    const found = hit(hx + 3.5, y, hz + 2);
    expect(found.length).toBe(1);
    expect(found[0]?.surface).toBe('stone');
    expect(Math.abs(found[0]?.rotation[0] ?? 0)).toBeGreaterThan(0.1);
  });

  it('composes a piece’s own collider rotation with its placement', () => {
    const stairs = buildKitPiece({ kind: 'stairs', width: 1, rise: 3, run: 4.5 });
    const yaw = new Matrix4()
      .makeTranslation(5, 0, 5)
      .multiply(new Matrix4().makeRotationY(Math.PI / 2));
    const [ramp] = placeColliders([{ piece: stairs, matrix: yaw }]);
    const local = stairs.colliders[0];
    if (!ramp || !local?.rotation) throw new Error('no ramp');
    const expected = new Quaternion()
      .setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
      .multiply(new Quaternion().fromArray(local.rotation));
    expect(ramp.rotation[0]).toBeCloseTo(expected.x, 6);
    expect(ramp.rotation[1]).toBeCloseTo(expected.y, 6);
    expect(ramp.rotation[2]).toBeCloseTo(expected.z, 6);
    expect(ramp.rotation[3]).toBeCloseTo(expected.w, 6);
    const c = new Vector3(...local.center).applyMatrix4(yaw);
    expect(ramp.center[0]).toBeCloseTo(c.x, 6);
    expect(ramp.center[2]).toBeCloseTo(c.z, 6);
  });
});
