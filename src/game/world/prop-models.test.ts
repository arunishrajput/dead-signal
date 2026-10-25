import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
} from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bakeLod } from './prop-models';

describe('bakeLod', () => {
  it('bakes quantized positions, node transforms and a texture transform into float geometry', () => {
    // A quad quantized like meshopt output: int16 normalized positions under a node scale of 2.
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Int16Array([0, 0, 0, 32767, 0, 0, 32767, 32767, 0]), 3, true),
    );
    geometry.setAttribute(
      'normal',
      new BufferAttribute(new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127]), 3, true),
    );
    geometry.setAttribute(
      'uv',
      new BufferAttribute(new Uint16Array([0, 0, 65535, 0, 65535, 65535]), 2, true),
    );
    const map = new Texture();
    map.repeat.set(0.5, 0.5);
    map.offset.set(0.25, 0);
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ map }));
    mesh.scale.setScalar(2);
    mesh.position.set(1, 0, 0);
    const level = new Group();
    level.position.set(100, 0, 0); // the level's own place doesn't matter
    level.add(mesh);

    const [part] = bakeLod(level);
    if (!part) throw new Error('no part');
    const p = part.geometry.getAttribute('position');
    expect(p.array).toBeInstanceOf(Float32Array);
    expect(p.getX(1)).toBeCloseTo(3, 4); // 1 + 2 × 1
    expect(p.getY(2)).toBeCloseTo(2, 4);
    expect(part.geometry.getAttribute('normal').getZ(0)).toBeCloseTo(1, 4);
    const uv = part.geometry.getAttribute('uv');
    expect(uv.getX(1)).toBeCloseTo(0.75, 4); // 0.25 + 0.5 × 1
    expect(uv.getY(2)).toBeCloseTo(0.5, 4);
    expect(part.material).toBe(mesh.material);
  });
});
