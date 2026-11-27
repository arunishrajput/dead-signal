import type { ListenersTuning, ListenerTier } from '@content/tuning/listeners';
import type { LodUniforms } from '@game/world/instanced-material';
import { createLodUniforms, setViewer } from '@game/world/instanced-material';
import { uniform } from 'three/tsl';
import type { BufferAttribute, Camera, MeshStandardNodeMaterial, Node } from 'three/webgpu';
import {
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  Sphere,
} from 'three/webgpu';
import { createListenerMaterial } from './listener-material';
import { buildListenerMesh, listenerGeometry } from './listener-mesh';

/**
 * Draws the Listeners (P14.6): two shader-instanced meshes (ADR-0014), the near body and the
 * low-poly far one, each a plain mesh at the origin over an `InstancedBufferGeometry` whose
 * per-instance `instanceA` = (x, y, z, scale) and `instanceB` = (face, head turn, pose, variant).
 * Every frame each shade within reach and in the view frustum goes into the bucket(s) its
 * distance needs (with margins: the materials fade the two into each other by dither). Two draw
 * calls for the whole town; no shadows (shades cast none, and none would be in budget).
 */

/** What the renderer reads per Listener (the crowd's arrays). */
export type ListenerView = {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly face: Float32Array;
  readonly head: Float32Array;
  readonly pose: Uint8Array;
  readonly scale: Float32Array;
  readonly variant: Float32Array;
};

export type ListenerRendererStats = {
  /** Shades drawn (each once, though one fading between the two is in both buckets). */
  shown: number;
  near: number;
  far: number;
  drawCalls: number;
  triangles: number;
};

export type ListenerRenderer = {
  readonly group: Group;
  /** The tier's distances and cap. */
  setTier(tier: ListenerTier): void;
  /** Re-buckets for this camera (once a frame, after the camera moved). */
  update(camera: Camera, view: ListenerView): void;
  /**
   * While true, each bucket keeps one invisible instance even when empty, so both shaders are
   * built behind the loading screen (`warmInPlace`) rather than on first sight.
   */
  warming: boolean;
  /** The memory of 1986 (P17.3): alive 0–1, and how far through their fading 0–1. */
  setMemory(living: number, fade: number): void;
  stats(): ListenerRendererStats;
  dispose(): void;
};

type Bucket = {
  readonly mesh: Mesh;
  readonly geometry: InstancedBufferGeometry;
  a: InstancedBufferAttribute;
  b: InstancedBufferAttribute;
  count: number;
  readonly triangles: number;
};

/** The camera may move this far in a frame without a bucket missing a shade its band shows. */
const MARGIN_M = 2;
const INITIAL_CAPACITY = 256;

const _frustum = new Frustum();
const _proj = new Matrix4();
const _sphere = new Sphere();

function createBucket(
  group: Group,
  name: string,
  geometry: InstancedBufferGeometry,
  material: MeshStandardNodeMaterial,
  triangles: number,
): Bucket {
  const a = new InstancedBufferAttribute(new Float32Array(INITIAL_CAPACITY * 4), 4);
  const b = new InstancedBufferAttribute(new Float32Array(INITIAL_CAPACITY * 4), 4);
  geometry.setAttribute('instanceA', a);
  geometry.setAttribute('instanceB', b);
  geometry.instanceCount = 0;
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  group.add(mesh);
  return { mesh, geometry, a, b, count: 0, triangles };
}

function grow(bucket: Bucket, need: number): void {
  const capacity = bucket.a.count;
  if (need <= capacity) return;
  const size = Math.max(need, capacity * 2);
  const a = new InstancedBufferAttribute(new Float32Array(size * 4), 4);
  const b = new InstancedBufferAttribute(new Float32Array(size * 4), 4);
  a.array.set(bucket.a.array);
  b.array.set(bucket.b.array);
  bucket.a = a;
  bucket.b = b;
  bucket.geometry.setAttribute('instanceA', a);
  bucket.geometry.setAttribute('instanceB', b);
}

function push(bucket: Bucket, v: ListenerView, i: number, scale: number): void {
  grow(bucket, bucket.count + 1);
  const k = bucket.count * 4;
  const a = bucket.a.array;
  const b = bucket.b.array;
  a[k] = v.x[i] ?? 0;
  a[k + 1] = v.y[i] ?? 0;
  a[k + 2] = v.z[i] ?? 0;
  a[k + 3] = scale;
  b[k] = v.face[i] ?? 0;
  b[k + 1] = v.head[i] ?? 0;
  b[k + 2] = v.pose[i] ?? 0;
  b[k + 3] = v.variant[i] ?? 0;
  bucket.count++;
}

function upload(attr: InstancedBufferAttribute, count: number): void {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count * 4);
  attr.needsUpdate = true;
}

function finish(bucket: Bucket): void {
  const { count } = bucket;
  bucket.geometry.instanceCount = count;
  bucket.mesh.visible = count > 0;
  if (count === 0) return;
  upload(bucket.a, count);
  upload(bucket.b, count);
}

/** A degenerate instance (scale 0) at the camera: draws nothing, builds the shader. */
const PARKED: ListenerView = {
  count: 1,
  x: new Float32Array(1),
  y: new Float32Array(1),
  z: new Float32Array(1),
  face: new Float32Array(1),
  head: new Float32Array(1),
  pose: new Uint8Array(1),
  scale: new Float32Array(1),
  variant: new Float32Array(1),
};

export function createListenerRenderer(
  tuning: ListenersTuning,
  wetness: Node<'float'>,
  tier: ListenerTier,
): ListenerRenderer {
  const group = new Group();
  group.name = 'listeners';
  let distances = tuning.render.tiers[tier];
  const lods: LodUniforms = createLodUniforms(distances.nearM, distances.farM, tuning.render.fadeM);
  const nearData = buildListenerMesh('near', tuning.body);
  const farData = buildListenerMesh('far', tuning.body);
  const nearSource = listenerGeometry(nearData);
  const farSource = listenerGeometry(farData);
  const instanced = (source: typeof nearSource): InstancedBufferGeometry => {
    const g = new InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'part'] as const) {
      g.setAttribute(name, source.getAttribute(name) as BufferAttribute);
    }
    g.setIndex(source.index);
    return g;
  };
  // The memory of 1986 (P17.3): the same people alive, fading as the names are read.
  const memory = { living: uniform(0), fade: uniform(0) };
  const nearMaterial = createListenerMaterial({ band: 'lod0', lods, wetness, tuning, memory });
  const farMaterial = createListenerMaterial({ band: 'lod1', lods, wetness, tuning, memory });
  const near = createBucket(
    group,
    'listeners near',
    instanced(nearSource),
    nearMaterial,
    nearData.indices.length / 3,
  );
  const far = createBucket(
    group,
    'listeners far',
    instanced(farSource),
    farMaterial,
    farData.indices.length / 3,
  );
  // Rewritten in place each frame (no allocation); `stats()` hands out a copy.
  const totals: ListenerRendererStats = { shown: 0, near: 0, far: 0, drawCalls: 0, triangles: 0 };

  const renderer: ListenerRenderer = {
    setMemory(living, fade) {
      memory.living.value = living;
      memory.fade.value = fade;
    },
    group,
    warming: true,
    setTier(next) {
      distances = tuning.render.tiers[next];
      lods.lod0M.value = distances.nearM;
      lods.lod1M.value = distances.farM;
    },
    update(camera, view) {
      camera.updateMatrixWorld();
      setViewer(camera);
      _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_proj, camera.coordinateSystem);
      const cx = camera.position.x;
      const cz = camera.position.z;
      const fade = tuning.render.fadeM;
      const nearTo = distances.nearM + fade + MARGIN_M;
      const farFrom = distances.nearM - fade - MARGIN_M;
      const farTo = distances.farM + fade;
      const cap = distances.maxDrawn;
      near.count = 0;
      far.count = 0;
      let shown = 0;
      for (let i = 0; i < view.count; i++) {
        if (shown >= cap) break;
        const x = view.x[i] ?? 0;
        const z = view.z[i] ?? 0;
        const d = Math.hypot(x - cx, z - cz);
        if (d > farTo) continue;
        const s = view.scale[i] ?? 1;
        _sphere.center.set(x, (view.y[i] ?? 0) + 0.9 * s, z);
        _sphere.radius = 1.1 * s;
        if (!_frustum.intersectsSphere(_sphere)) continue;
        if (d < nearTo) push(near, view, i, s);
        if (d > farFrom) push(far, view, i, s);
        shown++;
      }
      if (renderer.warming) {
        PARKED.x[0] = cx;
        PARKED.y[0] = camera.position.y;
        PARKED.z[0] = cz;
        if (near.count === 0) push(near, PARKED, 0, 0);
        if (far.count === 0) push(far, PARKED, 0, 0);
      }
      finish(near);
      finish(far);
      totals.shown = shown;
      totals.near = near.count;
      totals.far = far.count;
      totals.drawCalls = (near.count > 0 ? 1 : 0) + (far.count > 0 ? 1 : 0);
      totals.triangles = near.count * near.triangles + far.count * far.triangles;
    },
    stats: () => ({ ...totals }),
    dispose() {
      group.removeFromParent();
      for (const g of [near.geometry, far.geometry, nearSource, farSource]) g.dispose();
      nearMaterial.dispose();
      farMaterial.dispose();
    },
  };
  return renderer;
}
