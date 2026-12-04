/**
 * One draw a pass for a skinned body (P18.1): a glTF mesh with several primitives (the Chudail's
 * body and drape) loads as sibling SkinnedMeshes bound to one skeleton, and each is a draw in
 * every pass it falls in (six in the dhaba's hall on High: the view, two cascades, the torch, two
 * lamps). Siblings with the same skeleton and bind matrix merge into the first one's geometry
 * (cached per source geometry, so every body of a model shares it), and the rest leave the tree.
 */
import type { BufferGeometry, Object3D, SkinnedMesh } from 'three/webgpu';
import { BufferAttribute, BufferGeometry as Geometry, MathUtils } from 'three/webgpu';

const merged = new WeakMap<BufferGeometry, BufferGeometry>();

/** The skinned meshes left under `root`, siblings merged. Mutates the (cloned) tree. */
export function mergeSkinnedSiblings(root: Object3D): SkinnedMesh[] {
  const byParent = new Map<Object3D, SkinnedMesh[]>();
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.parent) return;
    const list = byParent.get(mesh.parent) ?? [];
    list.push(mesh);
    byParent.set(mesh.parent, list);
  });
  const out: SkinnedMesh[] = [];
  for (const meshes of byParent.values()) {
    const [first, ...rest] = meshes;
    if (!first) continue;
    const same = rest.filter(
      (m) =>
        m.bindMatrix.equals(first.bindMatrix) &&
        m.position.equals(first.position) &&
        m.quaternion.equals(first.quaternion) &&
        m.scale.equals(first.scale) &&
        m.skeleton.bones.length === first.skeleton.bones.length &&
        m.skeleton.bones.every((b, i) => b === first.skeleton.bones[i]),
    );
    if (same.length > 0) {
      let geometry = merged.get(first.geometry);
      if (!geometry) {
        geometry = mergeIndexed([first.geometry, ...same.map((m) => m.geometry)]);
        merged.set(first.geometry, geometry);
      }
      first.geometry = geometry;
      for (const m of same) m.removeFromParent();
    }
    out.push(first, ...rest.filter((m) => !same.includes(m)));
  }
  return out;
}

/**
 * Concatenates geometries with the same attributes (each attribute's array type from the first);
 * a geometry without an index counts its vertices in order. Groups are dropped (one material).
 */
export function mergeIndexed(parts: readonly BufferGeometry[]): BufferGeometry {
  const [first] = parts;
  if (!first) return new Geometry();
  const out = new Geometry();
  const counts = parts.map((g) => g.getAttribute('position').count);
  const vertices = counts.reduce((a, b) => a + b, 0);
  for (const name of Object.keys(first.attributes)) {
    const a = first.getAttribute(name) as BufferAttribute;
    const Typed = a.array.constructor as new (n: number) => typeof a.array;
    const array = new Typed(vertices * a.itemSize);
    let offset = 0;
    for (const g of parts) {
      const b = g.getAttribute(name) as BufferAttribute | undefined;
      if (!b || b.itemSize !== a.itemSize || b.normalized !== a.normalized) {
        throw new Error(`[body] can't merge: attribute ${name} differs between primitives`);
      }
      for (let i = 0; i < b.count; i++) {
        for (let c = 0; c < a.itemSize; c++) {
          // `getComponent` denormalizes (and reads interleaved data): store it as the first's.
          const v = b.getComponent(i, c);
          array[(offset + i) * a.itemSize + c] = a.normalized
            ? MathUtils.normalize(v, array as Parameters<typeof MathUtils.normalize>[1])
            : v;
        }
      }
      offset += b.count;
    }
    out.setAttribute(name, new BufferAttribute(array, a.itemSize, a.normalized));
  }
  const indices: number[] = [];
  let base = 0;
  parts.forEach((g, p) => {
    const index = g.getIndex();
    const count = counts[p] ?? 0;
    if (index) for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + base);
    else for (let i = 0; i < count; i++) indices.push(i + base);
    base += count;
  });
  out.setIndex(indices);
  out.boundingSphere = null;
  return out;
}
