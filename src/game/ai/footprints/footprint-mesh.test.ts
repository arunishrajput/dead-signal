import { FOOTPRINTS_TUNING } from '@content/tuning/footprints';
import type { InstancedBufferAttribute, InstancedBufferGeometry } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createFootprintMesh } from './footprint-mesh';
import { createFootprintTrail, LEFT_FOOT, RIGHT_FOOT } from './trail';

const T = FOOTPRINTS_TUNING;

describe('the footprints mesh (one draw, P13.8)', () => {
  it('draws nothing until there are prints, then one instance per live print', () => {
    const prints = createFootprintMesh(16, T);
    const trail = createFootprintTrail(16, T.fade, 4);
    const geometry = prints.mesh.geometry as InstancedBufferGeometry;
    prints.sync(trail, 0);
    expect(prints.drawn).toBe(0);
    expect(geometry.instanceCount).toBe(0);

    trail.add(1, 2, 3, 0.5, 0, 1, 0, LEFT_FOOT, 0, 0.8);
    trail.add(4, 5, 6, -0.5, 0.1, 0.99, 0, RIGHT_FOOT, 1, 0.4);
    prints.sync(trail, 1);
    expect(prints.drawn).toBe(2);
    const a = geometry.getAttribute('printA') as InstancedBufferAttribute;
    const b = geometry.getAttribute('printB') as InstancedBufferAttribute;
    const c = geometry.getAttribute('printC') as InstancedBufferAttribute;
    expect([a.getX(1), a.getY(1), a.getZ(1), a.getW(1)]).toEqual([4, 5, 6, -0.5]);
    // Left foot +1, right foot −1 (drawn mirrored).
    expect(b.getW(0)).toBe(1);
    expect(b.getW(1)).toBe(-1);
    expect(b.getX(1)).toBeCloseTo(0.1);
    expect(c.getX(1)).toBe(1);
    expect(c.getY(0)).toBeCloseTo(0.8);

    // Past the cap the oldest go; past their life all go, and nothing is drawn.
    for (let i = 0; i < 6; i++) trail.add(i, 0, 0, 0, 0, 1, 0, LEFT_FOOT, 2);
    prints.sync(trail, 2);
    expect(prints.drawn).toBe(4);
    trail.expire(1e4);
    prints.sync(trail, 1e4);
    expect(prints.drawn).toBe(0);
    prints.dispose();
  });

  it('is a blended decal: no depth write, pulled forward in depth, no shadow, never culled', () => {
    const prints = createFootprintMesh(4, T);
    const material = prints.mesh.material as MeshStandardNodeMaterial;
    expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetUnits).toBeLessThan(0);
    expect(material.positionNode).toBeTruthy();
    expect(material.opacityNode).toBeTruthy();
    expect(prints.mesh.castShadow).toBe(false);
    expect(prints.mesh.frustumCulled).toBe(false);
    prints.dispose();
  });
});
