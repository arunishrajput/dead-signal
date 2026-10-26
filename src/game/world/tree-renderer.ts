import type { TreeSpecies } from '@content/tuning/trees';
import type { TreeModel } from '@engine/procgen';
import { SCATTER_STRIDE } from '@engine/procgen';
import type { Camera, Material, Mesh } from 'three/webgpu';
import {
  BufferAttribute,
  Frustum,
  Group,
  InstancedBufferGeometry,
  Matrix4,
  Sphere,
} from 'three/webgpu';
import type { Bucket } from './instance-buckets';
import { clearBucket, createBucket, finishBucket, pushInstance } from './instance-buckets';
import { setViewer } from './instanced-material';

/**
 * Draws the scattered trees (P5.3), instanced in the shader (`tree-materials.ts`): every bucket
 * is a plain mesh over an `InstancedBufferGeometry` with `instanceA` = (x, y, z, scale) and
 * `instanceB` = (yaw, phase, model, 0) per tree. Per species and model, LOD0 and LOD1 have a bark
 * and a foliage mesh sharing their instance buffers; per species, one impostor quad mesh covers
 * every model (its row in the atlas). Which pixels of which LOD show is the materials' business
 * (they fade by the camera's distance to each root); this only decides which buckets a tree is in,
 * with margins so a bucket never lacks a tree its material would show:
 * - LOD0/LOD1, every frame, for trees near enough, culled per tree against the view frustum;
 * - impostors, whenever the camera has moved `IMPOSTOR_REFRESH_M` or chunks changed, every tree
 *   past the LOD1 band (no culling: a quad each).
 * Instances arrive sorted by rank (a uniform random number), so a lower density draws a prefix.
 */
export type TreeSet = {
  readonly id: string;
  readonly species: TreeSpecies;
  /** Per model: its two LODs' geometry. */
  readonly models: readonly (readonly [TreeModel, TreeModel])[];
  readonly bark: readonly [Material, Material];
  readonly foliage: readonly [Material, Material];
  /** Depth prepasses drawn before their lit pass (`tree-materials.ts`). */
  readonly foliageDepth: readonly [Material, Material];
  readonly impostor: Material;
};

export type TreeDistances = {
  lod0M: number;
  lod1M: number;
  /** How many of each species' models to draw (fewer = fewer draw calls). */
  models: number;
  fadeM: number;
  density: number;
  /** Impostors thin out from `fromM` to keep `keep` of them at `toM` (fog hides the gaps). */
  thin: { fromM: number; toM: number; keep: number };
};

/** A chunk's trees: scatter instances per species id. */
export type TreeChunk = Readonly<Record<string, Float32Array>>;

export type TreeRenderer = {
  readonly group: Group;
  /** A chunk's trees, or null to drop the chunk. */
  setChunk(key: number, x0: number, z0: number, size: number, trees: TreeChunk | null): void;
  setDistances(distances: TreeDistances): void;
  /** Whether LOD0 casts sun shadows (the tier's `shadows.vegetation`). */
  setShadows(on: boolean): void;
  /** Re-buckets for this camera (call once a frame, after the camera moved). */
  update(camera: Camera): void;
  stats(): { lod0: number; lod1: number; impostors: number; chunks: number };
  dispose(): void;
};

/** The camera may move this far between bucket updates of LOD0/LOD1 (they run every frame). */
const NEAR_MARGIN_M = 3;
const IMPOSTOR_REFRESH_M = 8;

const QUAD = {
  positions: new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]),
  uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
  indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
};

const _frustum = new Frustum();
const _proj = new Matrix4();
const _sphere = new Sphere();

/** An instanced geometry over a tree part's buffers (shared, not copied). */
export function treePartGeometry(part: TreeModel['bark']): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(part.positions, 3));
  g.setAttribute('normal', new BufferAttribute(part.normals, 3));
  g.setAttribute('uv', new BufferAttribute(part.uvs, 2));
  g.setAttribute('sway', new BufferAttribute(part.sway, 1));
  g.setIndex(new BufferAttribute(part.indices, 1));
  return g;
}

/** An instanced geometry of the impostor quad (bottom centre at the origin, 1 × 1). */
export function impostorGeometry(): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(QUAD.positions, 3));
  g.setAttribute('uv', new BufferAttribute(QUAD.uvs, 2));
  g.setIndex(new BufferAttribute(QUAD.indices, 1));
  return g;
}

export function createTreeRenderer(
  sets: readonly TreeSet[],
  initial: TreeDistances,
  castShadows = true,
): TreeRenderer {
  const group = new Group();
  group.name = 'trees';
  let distances = initial;
  const chunks = new Map<number, { x0: number; z0: number; size: number; trees: TreeChunk }>();
  const disposables: { dispose(): void }[] = [];
  /** LOD0's shadow casters (bark, foliage prepass). */
  const casters: Mesh[] = [];

  const perSet = sets.map((set) => ({
    set,
    models: set.models.map((lods) => {
      const lodBucket = (lod: 0 | 1, capacity: number): Bucket => {
        const foliage = treePartGeometry(lods[lod].foliage);
        // LOD0 casts shadows: the bark, and the foliage through its alpha-tested prepass.
        const shadows = lod === 0 && castShadows;
        const bucket = createBucket(
          group,
          [
            [treePartGeometry(lods[lod].bark), set.bark[lod], { shadows }],
            [foliage, set.foliageDepth[lod], { shadows, prepass: true }],
            [foliage, set.foliage[lod], { shadows: false }],
          ],
          capacity,
          disposables,
        );
        if (lod === 0) casters.push(...bucket.meshes.slice(0, 2));
        return bucket;
      };
      return {
        lod0: lodBucket(0, 128),
        lod1: lodBucket(1, 512),
        /** Culling sphere at scale 1: centre height and radius. */
        centerY: lods[0].heightM / 2,
        radius: Math.max(lods[0].heightM / 2, lods[0].crownRadiusM) + 1,
      };
    }),
    impostor: createBucket(
      group,
      [[impostorGeometry(), set.impostor, { shadows: false }]],
      4096,
      disposables,
    ),
  }));

  let impostorsDirty = true;
  let lastImpostorX = Number.NaN;
  let lastImpostorZ = Number.NaN;
  let totals = { lod0: 0, lod1: 0, impostors: 0 };

  const modelOf = (rank: number, models: number): number =>
    Math.min(models - 1, Math.floor(((rank * 997) % 1) * models));
  const phaseOf = (rank: number): number => (rank * 13.7) % 1;

  const rebuildImpostors = (cx: number, cz: number): void => {
    const from = distances.lod1M - distances.fadeM - IMPOSTOR_REFRESH_M - NEAR_MARGIN_M;
    const { thin } = distances;
    for (const { set, models, impostor } of perSet) {
      clearBucket(impostor);
      for (const chunk of chunks.values()) {
        const list = chunk.trees[set.id];
        if (!list) continue;
        for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
          const rank = list[i + 7] ?? 1;
          if (rank >= distances.density) break;
          const x = list[i] ?? 0;
          const z = list[i + 2] ?? 0;
          const d = Math.hypot(x - cx, z - cz);
          if (d < from) continue;
          const f = Math.min(1, Math.max(0, (d - thin.fromM) / (thin.toM - thin.fromM)));
          if (rank >= distances.density * (1 - f * (1 - thin.keep))) continue;
          pushInstance(
            impostor,
            x,
            list[i + 1] ?? 0,
            z,
            list[i + 4] ?? 1,
            list[i + 3] ?? 0,
            phaseOf(rank),
            modelOf(rank, Math.min(models.length, distances.models)),
            0,
          );
        }
      }
      finishBucket(impostor);
    }
    lastImpostorX = cx;
    lastImpostorZ = cz;
    impostorsDirty = false;
  };

  return {
    group,
    setChunk(key, x0, z0, size, trees) {
      if (trees) chunks.set(key, { x0, z0, size, trees });
      else if (!chunks.delete(key)) return;
      impostorsDirty = true;
    },
    setShadows(on) {
      for (const mesh of casters) mesh.castShadow = on;
    },
    setDistances(next) {
      distances = next;
      impostorsDirty = true;
    },
    update(camera) {
      const cx = camera.position.x;
      const cz = camera.position.z;
      // This frame's view: the renderer only updates it when it draws (later, or never on CI).
      camera.updateMatrixWorld();
      setViewer(camera);
      _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_proj, camera.coordinateSystem);
      const { lod0M, lod1M, fadeM, density } = distances;
      const near0 = lod0M + fadeM + NEAR_MARGIN_M;
      const from1 = lod0M - fadeM - NEAR_MARGIN_M;
      const near1 = lod1M + fadeM + NEAR_MARGIN_M;
      let lod0 = 0;
      let lod1 = 0;
      for (const { set, models } of perSet) {
        for (const m of models) {
          clearBucket(m.lod0);
          clearBucket(m.lod1);
        }
        for (const chunk of chunks.values()) {
          const list = chunk.trees[set.id];
          if (!list) continue;
          // Nearest point of the chunk: skip chunks wholly beyond LOD1.
          const dx = Math.max(chunk.x0 - cx, 0, cx - (chunk.x0 + chunk.size));
          const dz = Math.max(chunk.z0 - cz, 0, cz - (chunk.z0 + chunk.size));
          if (Math.hypot(dx, dz) > near1) continue;
          for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
            const rank = list[i + 7] ?? 1;
            if (rank >= density) break;
            const x = list[i] ?? 0;
            const z = list[i + 2] ?? 0;
            const d = Math.hypot(x - cx, z - cz);
            const in0 = d < near0;
            const in1 = d > from1 && d < near1;
            if (!in0 && !in1) continue;
            const model = modelOf(rank, Math.min(models.length, distances.models));
            const m = models[model];
            if (!m) continue;
            const y = list[i + 1] ?? 0;
            const s = list[i + 4] ?? 1;
            _sphere.center.set(x, y + m.centerY * s, z);
            _sphere.radius = m.radius * s;
            if (!_frustum.intersectsSphere(_sphere)) continue;
            const yaw = list[i + 3] ?? 0;
            const phase = phaseOf(rank);
            if (in0) pushInstance(m.lod0, x, y, z, s, yaw, phase, model, 0);
            if (in1) pushInstance(m.lod1, x, y, z, s, yaw, phase, model, 0);
          }
        }
        for (const m of models) {
          finishBucket(m.lod0);
          finishBucket(m.lod1);
          lod0 += m.lod0.instances.count;
          lod1 += m.lod1.instances.count;
        }
      }
      if (
        impostorsDirty ||
        Number.isNaN(lastImpostorX) ||
        Math.hypot(cx - lastImpostorX, cz - lastImpostorZ) > IMPOSTOR_REFRESH_M
      ) {
        rebuildImpostors(cx, cz);
      }
      let impostors = 0;
      for (const { impostor } of perSet) impostors += impostor.instances.count;
      totals = { lod0, lod1, impostors };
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
