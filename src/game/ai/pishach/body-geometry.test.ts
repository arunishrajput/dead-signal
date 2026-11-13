import { PISHACH_BODY_TUNING as T } from '@content/creatures/pishach';
import { describe, expect, it } from 'vitest';
import {
  BONE,
  createPishachBones,
  createPishachGeometry,
  PISHACH_BONE_PARENTS,
  PISHACH_BONES,
  pishachBind,
} from './body-geometry';

describe('the Pishach mesh', () => {
  const { geometry, bind } = createPishachGeometry(T);
  const pos = geometry.getAttribute('position');
  const count = pos.count;

  it('is one modest skinned geometry, float attributes, valid indices', () => {
    expect(count).toBeGreaterThan(1000);
    expect(count).toBeLessThan(8000);
    for (const name of ['position', 'normal', 'color', '_eye', 'skinWeight']) {
      expect(geometry.getAttribute(name).array).toBeInstanceOf(Float32Array);
    }
    const index = geometry.getIndex();
    expect(index).not.toBeNull();
    let max = 0;
    for (let i = 0; i < (index?.count ?? 0); i++) max = Math.max(max, index?.getX(i) ?? 0);
    expect(max).toBeLessThan(count);
    for (let i = 0; i < count; i++) {
      expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
    }
  });

  it('weights every vertex to valid bones, summing to one', () => {
    const si = geometry.getAttribute('skinIndex');
    const sw = geometry.getAttribute('skinWeight');
    for (let i = 0; i < count; i++) {
      const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
      expect(sum).toBeCloseTo(1, 5);
      for (const b of [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)]) {
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThan(PISHACH_BONES.length);
      }
    }
  });

  it('has eyes (for the eyeshine) and nothing else marked as eye', () => {
    const eye = geometry.getAttribute('_eye');
    let eyes = 0;
    let minY = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      if (eye.getX(i) > 0) {
        eyes++;
        minY = Math.min(minY, pos.getY(i));
      }
    }
    expect(eyes).toBeGreaterThan(20);
    expect(eyes).toBeLessThan(200);
    // In the head, above the neck's top.
    expect(minY).toBeGreaterThan((bind.positions[BONE.head] as readonly number[])[1] as number);
  });

  it('stands tall in its bind pose, the long arms hanging past the knees', () => {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    expect(box?.min.y ?? 1).toBeLessThan(0.03);
    expect(box?.max.y ?? 0).toBeGreaterThan(1.6);
    expect(box?.max.y ?? 9).toBeLessThan(2);
    const S = T.skeleton;
    const kneeY = S.ankleM + S.shinM;
    const fingertipY = bind.shoulderY - S.upperArmM - S.forearmM - S.handM - T.shape.fingerM;
    expect(fingertipY).toBeLessThan(kneeY);
  });

  it('makes a body its own parented bones in the bind pose', () => {
    const bones = createPishachBones(pishachBind(T));
    expect(bones).toHaveLength(PISHACH_BONES.length);
    bones[0]?.updateMatrixWorld(true);
    bones.forEach((bone, i) => {
      const parent = PISHACH_BONE_PARENTS[i] ?? -1;
      expect(bone.parent ?? null).toBe(parent >= 0 ? bones[parent] : null);
      const world = bone.getWorldPosition(bone.position.clone());
      const want = bind.positions[i] as readonly number[];
      expect(world.x).toBeCloseTo(want[0] as number, 6);
      expect(world.y).toBeCloseTo(want[1] as number, 6);
      expect(world.z).toBeCloseTo(want[2] as number, 6);
    });
  });
});
