import type { GrassTuning } from '@content/tuning/grass';
import type { Material } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3 } from 'three/webgpu';
import type { BakedBlades, PatchSlot } from './grass-plan';
import {
  BLADE_STRIDE,
  bakeBlades,
  bladeShape,
  keepAt,
  levelPattern,
  planPatches,
} from './grass-plan';

export type GrassRenderer = {
  readonly group: Group;
  /** Lays the patches round (x, z) out to `radiusM`, each drawing the blades it needs. */
  update(x: number, z: number, radiusM: number, density: number): void;
  stats(): { readonly patches: number; readonly blades: number };
  dispose(): void;
};

export type GrassRendererOptions = {
  readonly material: Material;
  /** One cell's blade pattern (`bladePattern`), sorted by rank. */
  readonly cell: Float32Array;
  readonly tuning: GrassTuning;
  /** The terrain's height (a patch's middle, for culling). */
  heightAt(x: number, z: number): number;
  /** Whether the terrain under the patch with this corner is shown (no grass on missing ground). */
  shown(x0: number, z0: number): boolean;
};

/** Height of a patch's culling sphere above and below its middle: this × its side, + 4 m. */
const SLOPE = 0.4;

/** A pooled patch mesh with its own geometries (their draw ranges are its own). */
type PatchMesh = { mesh: Mesh; near: BufferGeometry; far: BufferGeometry };

/** Baked blades as shared attributes (each patch's geometry draws a prefix of them). */
type Baked = {
  readonly position: BufferAttribute;
  readonly blade: BufferAttribute;
  readonly index: BufferAttribute;
  readonly indicesPerBlade: number;
  readonly blades: number;
};

const key = (level: number, ix: number, iz: number): number =>
  level * 2 ** 40 + (ix + 2 ** 19) * 2 ** 20 + (iz + 2 ** 19);

/**
 * Draws the grass (P5.5): quadtree patches round the camera (`planPatches`), each a mesh at its
 * corner drawing a prefix of its level's rank-sorted pattern (`bakeBlades`: plain geometry, not
 * instancing): exactly the share its nearest point needs (`keepAt` × density), with
 * single-triangle blades once that share is small. A level only bakes the prefix its patches can
 * need (they're never nearer than the split distance below them). The material thins within the
 * prefix by distance, so counts change without pops. three culls patches by their spheres.
 */
export function createGrassRenderer(options: GrassRendererOptions): GrassRenderer {
  const { material, tuning } = options;
  const group = new Group();
  group.name = 'grass';
  const nearShape = bladeShape(tuning.segments.near);
  const farShape = bladeShape(tuning.segments.far);
  const shared = (baked: BakedBlades): Baked => ({
    position: new BufferAttribute(baked.positions, 3),
    blade: new BufferAttribute(baked.blades, BLADE_STRIDE),
    index: new BufferAttribute(baked.indices, 1),
    indicesPerBlade: baked.indicesPerBlade,
    blades: baked.indices.length / baked.indicesPerBlade,
  });
  const levels = Array.from({ length: tuning.patch.splitM.length + 1 }, (_, level) => {
    const pattern = levelPattern(options.cell, level);
    const count = pattern.length / BLADE_STRIDE;
    // The most a patch of this level draws: it's never nearer than the split below it.
    const nearestM = level === 0 ? 0 : (tuning.patch.splitM[level - 1] ?? 0);
    const limit = Math.ceil(keepAt(nearestM, tuning.thinning) * count) + 4 ** level;
    const sizeM = tuning.patch.cellM * 2 ** level;
    const half = sizeM / 2;
    return {
      sizeM,
      count,
      near: shared(bakeBlades(pattern, limit, nearShape)),
      far: shared(bakeBlades(pattern, limit, farShape)),
      sphere: new Sphere(
        new Vector3(half, 0, half),
        Math.hypot(half * Math.SQRT2, sizeM * SLOPE + 4 + tuning.blade.heightM[1]),
      ),
      pool: [] as PatchMesh[],
    };
  });
  const geometries: BufferGeometry[] = [];
  const over = (baked: Baked, sphere: Sphere): BufferGeometry => {
    const g = new BufferGeometry();
    g.setAttribute('position', baked.position);
    g.setAttribute('blade', baked.blade);
    g.setIndex(baked.index);
    g.boundingSphere = sphere;
    geometries.push(g);
    return g;
  };

  const live = new Map<number, PatchMesh>();
  const slots: PatchSlot[] = [];
  const seen = new Set<number>();
  const drawn = { patches: 0, blades: 0 };

  return {
    group,
    update(x, z, radiusM, density) {
      const n = planPatches(x, z, radiusM, tuning.patch, slots);
      seen.clear();
      let patches = 0;
      let blades = 0;
      for (let i = 0; i < n; i++) {
        const slot = slots[i];
        const level = slot && levels[slot.level];
        if (!slot || !level) continue;
        const k = key(slot.level, slot.ix, slot.iz);
        seen.add(k);
        const x0 = slot.ix * level.sizeM;
        const z0 = slot.iz * level.sizeM;
        let patch = live.get(k);
        if (!patch) {
          patch = level.pool.pop() ?? {
            mesh: new Mesh(undefined, material),
            near: over(level.near, level.sphere),
            far: over(level.far, level.sphere),
          };
          const { mesh } = patch;
          mesh.receiveShadow = true;
          mesh.castShadow = false;
          mesh.matrixAutoUpdate = false;
          const half = level.sizeM / 2;
          mesh.position.set(x0, options.heightAt(x0 + half, z0 + half), z0);
          mesh.updateMatrix();
          live.set(k, patch);
          group.add(mesh);
        }
        const share = Math.min(1, keepAt(slot.nearestM, tuning.thinning) * density);
        const far = share <= tuning.farBelow;
        const baked = far ? level.far : level.near;
        const geometry = far ? patch.far : patch.near;
        const count = Math.min(baked.blades, Math.max(1, Math.ceil(share * level.count)));
        geometry.setDrawRange(0, count * baked.indicesPerBlade);
        if (patch.mesh.geometry !== geometry) patch.mesh.geometry = geometry;
        patch.mesh.visible = options.shown(x0, z0);
        if (patch.mesh.visible) {
          patches++;
          blades += count;
        }
      }
      for (const [k, patch] of live) {
        if (seen.has(k)) continue;
        live.delete(k);
        group.remove(patch.mesh);
        levels[Math.floor(k / 2 ** 40)]?.pool.push(patch);
      }
      drawn.patches = patches;
      drawn.blades = blades;
    },
    stats() {
      return { ...drawn };
    },
    dispose() {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      live.clear();
      for (const level of levels) level.pool.length = 0;
    },
  };
}
