import { RENDER_LAYERS } from '@engine/render/layers';
import type { BufferAttribute, BufferGeometry, Group, Material } from 'three/webgpu';
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three/webgpu';

/**
 * Buckets of shader-instanced meshes (P5.3/P5.4, ADR-0014): one or more meshes (a part each: bark
 * and foliage, a foliage depth prepass…) over geometries that share one pair of per-instance
 * buffers, `instanceA` (x, y, z, scale) and `instanceB` (yaw, phase, two values per kind). Fill a
 * bucket with `push`, then `finish` uploads only the used range and shows the meshes.
 */
export type Instances = { a: InstancedBufferAttribute; b: InstancedBufferAttribute; count: number };

export type Bucket = {
  readonly meshes: readonly Mesh[];
  readonly geometries: readonly InstancedBufferGeometry[];
  readonly instances: Instances;
};

/** One mesh of a bucket: its geometry (meshes may share one), material and flags. */
export type BucketPart = readonly [
  InstancedBufferGeometry,
  Material,
  { readonly shadows: boolean; readonly prepass?: boolean },
];

/** Depth prepasses draw before everything else; lit passes test against their depth. */
export const PREPASS_RENDER_ORDER = -3;

/** Fresh per-instance buffers for `capacity` instances. */
export function createInstances(capacity: number): Instances {
  return {
    a: new InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
    b: new InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
    count: 0,
  };
}

/** An instanced geometry over a mesh geometry's attributes and index (shared, not copied). */
export function instancedOver(source: BufferGeometry): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    g.setAttribute(name, attribute as BufferAttribute);
  }
  if (source.index) g.setIndex(source.index);
  return g;
}

/** A bucket of `parts` in `group`; its geometries are added to `disposables`. */
export function createBucket(
  group: Group,
  parts: readonly BucketPart[],
  capacity: number,
  disposables: { dispose(): void }[],
): Bucket {
  const instances = createInstances(capacity);
  const geometries = [...new Set(parts.map(([g]) => g))];
  for (const geometry of geometries) {
    geometry.setAttribute('instanceA', instances.a);
    geometry.setAttribute('instanceB', instances.b);
    geometry.instanceCount = 0;
    disposables.push(geometry);
  }
  const meshes = parts.map(([geometry, material, o]) => {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    // Only the sun's near cascades see this layer (engine/render/layers.ts).
    mesh.layers.set(RENDER_LAYERS.vegetation);
    mesh.castShadow = o.shadows;
    mesh.receiveShadow = !o.prepass;
    if (o.prepass) mesh.renderOrder = PREPASS_RENDER_ORDER;
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  });
  return { meshes, geometries, instances };
}

/** Room for `need` instances: bigger buffers (copied) on every geometry of the bucket. */
function grow(b: Bucket, need: number): void {
  const capacity = b.instances.a.count;
  if (need <= capacity) return;
  const next = createInstances(Math.max(need, capacity * 2));
  next.a.array.set(b.instances.a.array);
  next.b.array.set(b.instances.b.array);
  b.instances.a = next.a;
  b.instances.b = next.b;
  for (const g of b.geometries) {
    g.setAttribute('instanceA', next.a);
    g.setAttribute('instanceB', next.b);
  }
}

/** Starts refilling a bucket. */
export function clearBucket(b: Bucket): void {
  b.instances.count = 0;
}

/** Appends one instance. */
export function pushInstance(
  b: Bucket,
  x: number,
  y: number,
  z: number,
  scale: number,
  yaw: number,
  phase: number,
  e0: number,
  e1: number,
): void {
  grow(b, b.instances.count + 1);
  const k = b.instances.count * 4;
  const a = b.instances.a.array;
  const bb = b.instances.b.array;
  a[k] = x;
  a[k + 1] = y;
  a[k + 2] = z;
  a[k + 3] = scale;
  bb[k] = yaw;
  bb[k + 1] = phase;
  bb[k + 2] = e0;
  bb[k + 3] = e1;
  b.instances.count++;
}

/** Shows the bucket's meshes with its instances and uploads only the range in use. */
export function finishBucket(b: Bucket): void {
  const { count } = b.instances;
  for (const g of b.geometries) g.instanceCount = count;
  for (const mesh of b.meshes) mesh.visible = count > 0;
  if (count === 0) return;
  for (const attr of [b.instances.a, b.instances.b]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * 4);
    attr.needsUpdate = true;
  }
}
