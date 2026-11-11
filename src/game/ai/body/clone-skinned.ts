/**
 * Clones a skinned model so the copy has its own bones (P13.5): `Object3D.clone()` leaves the
 * cloned meshes bound to the source's skeleton. The same steps as three's
 * `SkeletonUtils.clone`, which we can't import: it imports bare `three` (ADR-0008), which would
 * pull a second copy of three into the bundle. Geometry and materials stay shared.
 */
import type { Bone, Object3D, SkinnedMesh } from 'three/webgpu';

function parallel(a: Object3D, b: Object3D, visit: (a: Object3D, b: Object3D) => void): void {
  visit(a, b);
  for (let i = 0; i < a.children.length; i++) {
    const ca = a.children[i];
    const cb = b.children[i];
    if (ca && cb) parallel(ca, cb, visit);
  }
}

export function cloneSkinned(source: Object3D): Object3D {
  const copy = source.clone(true);
  const toCopy = new Map<Object3D, Object3D>();
  const toSource = new Map<Object3D, Object3D>();
  parallel(source, copy, (s, c) => {
    toCopy.set(s, c);
    toSource.set(c, s);
  });
  copy.traverse((node) => {
    const mesh = node as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const src = toSource.get(mesh) as SkinnedMesh | undefined;
    if (!src) return;
    const skeleton = src.skeleton.clone();
    skeleton.bones = src.skeleton.bones.map((b) => (toCopy.get(b) as Bone | undefined) ?? b);
    mesh.bindMatrix.copy(src.bindMatrix);
    mesh.bind(skeleton, mesh.bindMatrix);
  });
  return copy;
}
