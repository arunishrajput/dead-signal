import { SCATTER_STRIDE } from '@engine/procgen';
import type { BufferGeometry, Camera, Material, Mesh } from 'three/webgpu';
import { Frustum, Group, Matrix4, Sphere } from 'three/webgpu';
import type { Bucket, BucketPart } from './instance-buckets';
import {
  clearBucket,
  createBucket,
  finishBucket,
  instancedOver,
  pushInstance,
} from './instance-buckets';
import { setViewer } from './instanced-material';
import type { ScatterChunk } from './scatter-colliders';

/** One mesh of a prop's LOD: its geometry, lit material and optional depth prepass. */
export type PropPart = {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly prepass?: Material;
  readonly shadows: boolean;
};

/** A scatter variant drawn as instanced props (`prop-materials.ts`). */
export type PropSet = {
  readonly id: string;
  readonly lods: readonly [readonly PropPart[], readonly PropPart[]];
  /** Multiplies the scatter's scale. */
  readonly baseScale: number;
  /** Culling sphere at scale 1: centre height and radius. */
  readonly centerY: number;
  readonly radius: number;
  /** Which tier density thins it: undergrowth follows the vegetation density fully. */
  readonly thinning: 'vegetation' | 'props';
};

export type PropDistances = {
  /** Per set id: LOD0 up to `lod0M`, LOD1 up to `fadeOutM`, then nothing (dithered). */
  readonly bands: Readonly<Record<string, { readonly lod0M: number; readonly fadeOutM: number }>>;
  readonly fadeM: number;
  /** Instances with rank below these are drawn. */
  readonly density: { readonly vegetation: number; readonly props: number };
};

export type PropRenderer = {
  readonly group: Group;
  setChunk(key: number, x0: number, z0: number, size: number, instances: ScatterChunk | null): void;
  setDistances(distances: PropDistances): void;
  /** Whether the parts that cast sun shadows do (the tier's `shadows.vegetation`). */
  setShadows(on: boolean): void;
  /** Re-buckets for this camera (once a frame, after the camera moved). */
  update(camera: Camera): void;
  stats(): { readonly lod0: number; readonly lod1: number; readonly chunks: number };
  dispose(): void;
};

/** The camera may move this far between bucket updates (every frame). */
const MARGIN_M = 2;

const _frustum = new Frustum();
const _proj = new Matrix4();
const _sphere = new Sphere();

/**
 * Draws scattered undergrowth and props (P5.4) with shader instancing: per variant, a LOD0 and a
 * LOD1 bucket refilled every frame from the chunks near the camera, culled per instance against
 * the view, with margins round each band so a bucket never lacks an instance its material shows
 * (the materials fade by distance themselves). Instances arrive sorted by rank, so a tier's
 * density draws a prefix. `instanceB.zw` carries the ground normal's x and z.
 */
export function createPropRenderer(
  sets: readonly PropSet[],
  initial: PropDistances,
  castShadows = true,
): PropRenderer {
  const group = new Group();
  group.name = 'props';
  let distances = initial;
  const chunks = new Map<
    number,
    { x0: number; z0: number; size: number; instances: ScatterChunk }
  >();
  const disposables: { dispose(): void }[] = [];

  /** The meshes that cast shadows when the tier allows. */
  const casters: Mesh[] = [];
  const bucketOf = (parts: readonly PropPart[], capacity: number): Bucket => {
    const list: BucketPart[] = [];
    const casting: boolean[] = [];
    for (const part of parts) {
      const geometry = instancedOver(part.geometry);
      if (part.prepass) {
        list.push([
          geometry,
          part.prepass,
          { shadows: part.shadows && castShadows, prepass: true },
        ]);
        casting.push(part.shadows);
      }
      const shadows = part.prepass ? false : part.shadows;
      list.push([geometry, part.material, { shadows: shadows && castShadows }]);
      casting.push(shadows);
    }
    const bucket = createBucket(group, list, capacity, disposables);
    bucket.meshes.forEach((mesh, i) => {
      if (casting[i]) casters.push(mesh);
    });
    return bucket;
  };
  const perSet = sets.map((set) => ({
    set,
    lod0: bucketOf(set.lods[0], 256),
    lod1: bucketOf(set.lods[1], 1024),
  }));
  let totals = { lod0: 0, lod1: 0 };
  const phaseOf = (rank: number): number => (rank * 13.7) % 1;

  return {
    group,
    setChunk(key, x0, z0, size, instances) {
      if (instances) chunks.set(key, { x0, z0, size, instances });
      else chunks.delete(key);
    },
    setShadows(on) {
      for (const mesh of casters) mesh.castShadow = on;
    },
    setDistances(next) {
      distances = next;
    },
    update(camera) {
      const cx = camera.position.x;
      const cz = camera.position.z;
      // This frame's view: the renderer only updates it when it draws (later, or never on CI).
      camera.updateMatrixWorld();
      setViewer(camera);
      _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_proj, camera.coordinateSystem);
      const fade = distances.fadeM;
      let lod0 = 0;
      let lod1 = 0;
      for (const { set, lod0: b0, lod1: b1 } of perSet) {
        clearBucket(b0);
        clearBucket(b1);
        const band = distances.bands[set.id];
        if (!band) continue;
        const near0 = band.lod0M + fade + MARGIN_M;
        const from1 = band.lod0M - fade - MARGIN_M;
        const end = band.fadeOutM + fade + MARGIN_M;
        const density = distances.density[set.thinning];
        for (const chunk of chunks.values()) {
          const list = chunk.instances[set.id];
          if (!list) continue;
          const dx = Math.max(chunk.x0 - cx, 0, cx - (chunk.x0 + chunk.size));
          const dz = Math.max(chunk.z0 - cz, 0, cz - (chunk.z0 + chunk.size));
          if (Math.hypot(dx, dz) > end) continue;
          for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
            const rank = list[i + 7] ?? 1;
            if (rank >= density) break;
            const x = list[i] ?? 0;
            const z = list[i + 2] ?? 0;
            const d = Math.hypot(x - cx, z - cz);
            const in0 = d < near0;
            const in1 = d > from1 && d < end;
            if (!in0 && !in1) continue;
            const y = list[i + 1] ?? 0;
            const s = (list[i + 4] ?? 1) * set.baseScale;
            _sphere.center.set(x, y + set.centerY * s, z);
            _sphere.radius = set.radius * s;
            if (!_frustum.intersectsSphere(_sphere)) continue;
            const yaw = list[i + 3] ?? 0;
            const phase = phaseOf(rank);
            const nx = list[i + 5] ?? 0;
            const nz = list[i + 6] ?? 0;
            if (in0) pushInstance(b0, x, y, z, s, yaw, phase, nx, nz);
            if (in1) pushInstance(b1, x, y, z, s, yaw, phase, nx, nz);
          }
        }
        finishBucket(b0);
        finishBucket(b1);
        lod0 += b0.instances.count;
        lod1 += b1.instances.count;
      }
      totals = { lod0, lod1 };
    },
    stats() {
      return { ...totals, chunks: chunks.size };
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      chunks.clear();
    },
  };
}
