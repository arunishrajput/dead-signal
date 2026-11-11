import type { FootprintsTuning } from '@content/tuning/footprints';
import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
} from 'three/webgpu';
import { createFootprintMaterial } from './footprint-material';
import type { FootprintTrail } from './trail';
import { createFootprintView, LEFT_FOOT } from './trail';

/**
 * The prints' one draw (P13.8): a mesh over an `InstancedBufferGeometry` of a quad, one instance
 * per live print (`instanceCount` = the trail's count, so none drawn means no draw call at all).
 * Never culled (a few hundred quads at most; one draw) and never a shadow caster; its pipeline is
 * built by the loading screen's warm-up compile while it still has no instances.
 */
export type FootprintMesh = {
  readonly mesh: Mesh;
  /** Instances drawn now (the live prints). */
  readonly drawn: number;
  /** Sets the clock and, when the trail changed since the last sync, rewrites the instances. */
  sync(trail: FootprintTrail, nowS: number): void;
  dispose(): void;
};

export function createFootprintMesh(capacity: number, tuning: FootprintsTuning): FootprintMesh {
  const a = new Float32Array(capacity * 4);
  const b = new Float32Array(capacity * 4);
  const c = new Float32Array(capacity * 4);
  const attributes = [a, b, c].map((array) => {
    const attribute = new InstancedBufferAttribute(array, 4);
    attribute.setUsage(DynamicDrawUsage);
    return attribute;
  });
  const geometry = new InstancedBufferGeometry();
  // A unit quad on y = 0: x across, z along (−z toward the toes; v = 1 there).
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5]),
      3,
    ),
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
  );
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
  geometry.setIndex([0, 2, 1, 2, 3, 1]);
  const [attrA, attrB, attrC] = attributes;
  if (!attrA || !attrB || !attrC) throw new Error('[footprints] attributes');
  geometry.setAttribute('printA', attrA);
  geometry.setAttribute('printB', attrB);
  geometry.setAttribute('printC', attrC);
  geometry.instanceCount = 0;

  const { material, nowS } = createFootprintMaterial(tuning);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'footprints';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;

  const view = createFootprintView();
  let version = -1;
  return {
    mesh,
    get drawn() {
      return geometry.instanceCount;
    },
    sync(trail, now) {
      nowS.value = now;
      if (trail.version === version) return;
      version = trail.version;
      const count = Math.min(trail.count, capacity);
      for (let i = 0; i < count; i++) {
        trail.read(i, view);
        const o = i * 4;
        a[o] = view.x;
        a[o + 1] = view.y;
        a[o + 2] = view.z;
        a[o + 3] = view.yawRad;
        b[o] = view.nx;
        b[o + 1] = view.ny;
        b[o + 2] = view.nz;
        b[o + 3] = view.foot === LEFT_FOOT ? 1 : -1;
        c[o] = view.atS;
        c[o + 1] = view.strength;
        c[o + 2] = view.seed;
        c[o + 3] = 0;
      }
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        if (count > 0) attribute.addUpdateRange(0, count * 4);
        if (count > 0) attribute.needsUpdate = true;
      }
      geometry.instanceCount = count;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
