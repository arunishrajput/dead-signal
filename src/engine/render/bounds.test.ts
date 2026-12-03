import { BoxGeometry, BufferGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { boundingSphereFromBox } from './bounds';

describe('boundingSphereFromBox', () => {
  it('holds every vertex, centred on the box', () => {
    const g = new BoxGeometry(2, 4, 6).translate(10, 0, -3);
    boundingSphereFromBox(g);
    const s = g.boundingSphere;
    expect(s?.center.toArray()).toEqual([10, 0, -3]);
    expect(s?.radius).toBeCloseTo(Math.hypot(1, 2, 3), 6);
    const p = new Vector3();
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(s?.containsPoint(p.fromBufferAttribute(pos, i))).toBe(true);
    }
  });

  it('is empty for an empty geometry', () => {
    const g = new BufferGeometry();
    boundingSphereFromBox(g);
    expect(g.boundingSphere?.isEmpty()).toBe(true);
  });
});
