import { TREE_TUNING } from '@content/tuning/trees';
import type { LoadedTextureSet } from '@engine/assets';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { TreeModel } from '@engine/procgen';
import { buildTree, chunksPerSide, SCATTER_STRIDE } from '@engine/procgen';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualityStore, QualityTier } from '@engine/render/quality';
import { useRenderer } from '@engine/render/useRenderer';
import { useAssets } from '@game/assets/AssetProvider';
import type { PlayerPose } from '@game/player/pose';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import type { InstancedBufferGeometry, Material } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import type { ChunkHub } from './chunk-hub';
import { acquireFoliageAtlas, FOLIAGE_ATLAS_CELLS, releaseFoliageAtlas } from './foliage-texture';
import { bakeImpostors } from './impostors';
import { createInstances } from './instance-buckets';
import { createLodUniforms } from './instanced-material';
import type { ScatterChunkEntry } from './scatter-colliders';
import { createScatterColliders } from './scatter-colliders';
import type { SurfaceMap } from './surface-map';
import type { TreeMaterials } from './tree-materials';
import { createImpostorMaterial, createTreeMaterials } from './tree-materials';
import type { TreeDistances, TreeSet } from './tree-renderer';
import { createTreeRenderer, impostorGeometry, treePartGeometry } from './tree-renderer';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldTreesProps = {
  readonly world: OpenWorld;
  readonly hub: ChunkHub;
  readonly uniforms: WorldUniforms;
  readonly quality: QualityStore;
  readonly pose: PlayerPose;
  readonly surfaces: SurfaceMap;
  /** Called once the impostors are baked and the materials exist (they compile behind loading). */
  readonly onReady: () => void;
};

const treeLog = log.logger('trees');
/** Give up waiting for the bark texture after this long (flat bark then). */
const TEXTURE_WAIT_MS = 15_000;
type SpeciesId = keyof typeof TREE_TUNING.species;
const SPECIES = Object.keys(TREE_TUNING.species) as SpeciesId[];

function distancesFor(tier: QualityTier, density: number): TreeDistances {
  const lods = TREE_TUNING.lods[tier];
  // Trees thin less than undergrowth: Low keeps 70% of them.
  return {
    ...lods,
    fadeM: TREE_TUNING.fadeM,
    density: 0.5 + 0.5 * density,
    thin: TREE_TUNING.impostorThinning,
  };
}

/** A plain geometry for a tree part (bake meshes). */
function plain(part: TreeModel['bark']): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(part.positions, 3));
  g.setAttribute('normal', new BufferAttribute(part.normals, 3));
  g.setAttribute('uv', new BufferAttribute(part.uvs, 2));
  g.setIndex(new BufferAttribute(part.indices, 1));
  return g;
}

/**
 * The open world's trees (P5.3): procedural deodar, chir pine and banj oak models (two seeds
 * each, two LODs), a canvas foliage atlas, impostors baked at load, an instanced renderer over
 * the chunks' scatter (`tree-renderer.ts`), wind sway, dithered LOD fades and pooled trunk
 * colliders near the player. Debug: `__DS__.state().trees`, `__DS__.trees.{stats, visible}`.
 */
export function WorldTrees(props: WorldTreesProps): null {
  const { world, hub, uniforms, quality, pose, surfaces, onReady } = props;
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const assets = useAssets();
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const { world: physics, rapier } = useRapier();

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const started = performance.now();
    const settings = quality.getState().settings;
    const lods = TREE_TUNING.lods[settings.tier];
    const lodUniforms = createLodUniforms(lods.lod0M, lods.lod1M, TREE_TUNING.fadeM);
    const atlas = acquireFoliageAtlas(TREE_TUNING.atlas);
    cleanups.push(releaseFoliageAtlas);
    const atlasPx = [
      TREE_TUNING.atlas.cellPx * FOLIAGE_ATLAS_CELLS,
      TREE_TUNING.atlas.cellPx,
    ] as const;

    const built = SPECIES.map((id) => {
      const species = TREE_TUNING.species[id];
      const models = Array.from({ length: species.models }, (_, k) => {
        const lod0 = buildTree(species.recipe, 0, `${id}-${k}`);
        const lod1 = buildTree(species.recipe, 1, `${id}-${k}`);
        return [lod0, lod1] as const;
      });
      const materials = createTreeMaterials(
        species,
        atlas,
        atlasPx,
        TREE_TUNING.atlas.alphaCutoff,
        uniforms.wind.uniforms,
        lodUniforms,
        uniforms.wetness,
      );
      cleanups.push(() => materials.dispose());
      return { id, species, models, materials };
    });

    const barkIds = [...new Set(SPECIES.map((id) => TREE_TUNING.species[id].bark.texture))];
    const held: AssetId[] = [];
    const loadBark = Promise.all(
      barkIds.map((id) =>
        assets.acquireTextureSet(id).then((set) => {
          held.push(id);
          return [id, set] as const;
        }),
      ),
    );
    cleanups.push(() => {
      for (const id of held) assets.release(id);
    });
    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), TEXTURE_WAIT_MS),
    );

    const start = (bark: readonly (readonly [string, LoadedTextureSet])[] | null): void => {
      if (cancelled) return;
      if (bark) {
        const byId = new Map(bark);
        for (const b of built) {
          const set = byId.get(b.species.bark.texture);
          if (set) b.materials.setBark(set);
        }
      } else {
        treeLog.warn('bark textures missing: flat bark');
      }
      // Bake every species' models into one impostor atlas (a row per model), from LOD0.
      const bakeGeometries: BufferGeometry[] = [];
      const sets: TreeSet[] = built.map((b) => {
        const parts = b.models.map(([lod0]) => {
          const barkG = plain(lod0.bark);
          const foliageG = plain(lod0.foliage);
          bakeGeometries.push(barkG, foliageG);
          return [
            {
              geometry: barkG,
              albedo: b.materials.bake.albedo.bark,
              normal: b.materials.bake.normal.bark,
            },
            {
              geometry: foliageG,
              albedo: b.materials.bake.albedo.foliage,
              normal: b.materials.bake.normal.foliage,
            },
          ];
        });
        const atlas = bakeImpostors(renderer, parts, TREE_TUNING.impostor);
        cleanups.push(() => atlas.dispose());
        const impostor = createImpostorMaterial(
          b.species,
          atlas,
          uniforms.wind.uniforms,
          lodUniforms,
          uniforms.wetness,
        );
        cleanups.push(() => impostor.dispose());
        return {
          id: b.id,
          species: b.species,
          models: b.models,
          bark: b.materials.bark,
          foliage: b.materials.foliage,
          foliageDepth: b.materials.foliageDepth,
          impostor,
        };
      });
      for (const g of bakeGeometries) g.dispose();

      const tierDensity = () => quality.getState().settings.vegetation.density;
      const trees = createTreeRenderer(
        sets,
        distancesFor(settings.tier, tierDensity()),
        settings.shadows.vegetation,
      );
      scene.add(trees.group);
      cleanups.push(() => trees.dispose());

      const precompile = treePrecompile(
        built.map((b) => b.materials),
        sets,
        settings.shadows.vegetation,
      );
      scene.add(precompile.group);
      cleanups.push(precompile.dispose);

      const side = chunksPerSide(world.grid);
      const size = world.grid.chunkSizeM;
      const treeChunks = new Map<number, ScatterChunkEntry>();
      const unsubscribe = hub.subscribe({
        apply: (data) => {
          const key = data.cz * side + data.cx;
          const found: Record<string, Float32Array> = {};
          let any = false;
          for (const layer of data.scatter ?? []) {
            if ((SPECIES as string[]).includes(layer.id)) {
              found[layer.id] = layer.data;
              any = true;
            }
          }
          if (!any) {
            if (treeChunks.delete(key)) trees.setChunk(key, 0, 0, size, null);
            return;
          }
          // A rebuild at another LOD carries the same scatter: nothing to do.
          const known = treeChunks.get(key)?.instances;
          if (known && SPECIES.every((id) => known[id] === found[id])) return;
          treeChunks.set(key, { x0: data.originX, z0: data.originZ, size, instances: found });
          trees.setChunk(key, data.originX, data.originZ, size, found);
        },
        unload: (cx, cz) => {
          const key = cz * side + cx;
          treeChunks.delete(key);
          trees.setChunk(key, 0, 0, size, null);
        },
      });
      cleanups.push(unsubscribe);

      const colliders = createScatterColliders({
        world: physics,
        rapier,
        surfaces,
        shapes: Object.fromEntries(
          SPECIES.map((id) => {
            const s = TREE_TUNING.species[id];
            const shape = {
              kind: 'upright',
              radiusM: s.recipe.trunk.baseRadiusM,
              heightM: s.collider.heightM,
              surface: 'wood',
            } as const;
            return [id, shape];
          }),
        ),
        radiusM: TREE_TUNING.colliders.radiusM,
        hysteresisM: TREE_TUNING.colliders.hysteresisM,
      });
      cleanups.push(() => colliders.dispose());

      const unsubscribeQuality = quality.subscribe((state, previous) => {
        if (state.settings === previous.settings) return;
        const next = distancesFor(state.settings.tier, state.settings.vegetation.density);
        lodUniforms.lod0M.value = next.lod0M;
        lodUniforms.lod1M.value = next.lod1M;
        trees.setDistances(next);
        trees.setShadows(state.settings.shadows.vegetation);
      });
      cleanups.push(unsubscribeQuality);

      let visible = true;
      cleanups.push(
        scheduler.register({
          id: 'world.trees',
          phase: 'lateUpdate',
          order: 50,
          enabled: true,
          update: () => {
            if (visible) trees.update(camera);
          },
        }),
        scheduler.register({
          id: 'world.tree-colliders',
          phase: 'lateUpdate',
          tickHz: TREE_TUNING.colliders.hz,
          enabled: true,
          update: () =>
            colliders.update(
              pose.x,
              pose.z,
              treeChunks,
              distancesFor(quality.getState().settings.tier, tierDensity()).density,
            ),
        }),
        exposeDebugState('trees', () => ({
          ...trees.stats(),
          colliders: colliders.count,
          pooledColliders: colliders.pooled,
        })),
        exposeDebug('trees', {
          stats: () => ({ ...trees.stats(), colliders: colliders.count }),
          /** Every drawn tree within `radiusM` of (x, z): [x, y, z, trunk radius] each (tests). */
          near: (x: number, z: number, radiusM: number) => {
            const found: [number, number, number, number][] = [];
            const density = distancesFor(quality.getState().settings.tier, tierDensity()).density;
            for (const chunk of treeChunks.values()) {
              for (const id of SPECIES) {
                const list = chunk.instances[id];
                if (!list) continue;
                for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
                  if ((list[i + 7] ?? 1) >= density) break;
                  const tx = list[i] ?? 0;
                  const tz = list[i + 2] ?? 0;
                  if (Math.hypot(tx - x, tz - z) > radiusM) continue;
                  const r = TREE_TUNING.species[id].recipe.trunk.baseRadiusM * (list[i + 4] ?? 1);
                  found.push([tx, list[i + 1] ?? 0, tz, r]);
                }
              }
            }
            return found;
          },
          /** The tree nearest (x, z) among the loaded chunks: [x, y, z, trunk radius]. */
          nearest: (x: number, z: number) => {
            let best: [number, number, number, number] | null = null;
            let bestD = Number.POSITIVE_INFINITY;
            const density = distancesFor(quality.getState().settings.tier, tierDensity()).density;
            for (const chunk of treeChunks.values()) {
              for (const id of SPECIES) {
                const list = chunk.instances[id];
                if (!list) continue;
                for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
                  if ((list[i + 7] ?? 1) >= density) break;
                  const tx = list[i] ?? 0;
                  const tz = list[i + 2] ?? 0;
                  const d = Math.hypot(tx - x, tz - z);
                  if (d >= bestD) continue;
                  bestD = d;
                  const radius =
                    TREE_TUNING.species[id].recipe.trunk.baseRadiusM * (list[i + 4] ?? 1);
                  best = [tx, list[i + 1] ?? 0, tz, radius];
                }
              }
            }
            return best;
          },
          visible: (on: boolean) => {
            visible = on;
            trees.group.visible = on;
          },
          /** Debug, perf: hide one part (`bark`, `foliage`, `impostor`) or LOD0's shadows. */
          part: (kind: 'bark' | 'foliage' | 'impostor' | 'shadows' | 'receive', on: boolean) => {
            for (const child of trees.group.children) {
              if (!(child instanceof Mesh)) continue;
              const name = (child.material as Material).name;
              if (kind === 'shadows') {
                if (name.endsWith('lod0')) child.castShadow = on;
              } else if (kind === 'receive') {
                child.receiveShadow = on;
              } else if (name.includes(kind)) {
                child.material.visible = on;
              }
            }
          },
        }),
      );
      treeLog.info(
        `${sets.reduce((n, s) => n + s.models.length, 0)} tree models, impostors baked (${(performance.now() - started).toFixed(0)} ms)`,
      );
      onReady();
    };

    Promise.race([loadBark, timeout]).then(start, (error: unknown) => {
      treeLog.warn('bark textures failed: flat bark', error);
      start(null);
    });

    return () => {
      cancelled = true;
      for (const cleanup of cleanups.reverse()) cleanup();
    };
  }, [
    world,
    hub,
    uniforms,
    quality,
    pose,
    surfaces,
    onReady,
    scheduler,
    renderer,
    assets,
    scene,
    camera,
    physics,
    rapier,
  ]);

  return null;
}

/**
 * Zero-area meshes for every tree material (`engine/render/precompile.ts`), with the buckets'
 * attribute layout, so their shader builds are the ones the real buckets use.
 */
function treePrecompile(
  materials: readonly TreeMaterials[],
  sets: readonly TreeSet[],
  castShadows: boolean,
): { group: ReturnType<typeof createPrecompileGroup>; dispose(): void } {
  const geometries: BufferGeometry[] = [];
  const meshes: Mesh[] = [];
  const empty = {
    positions: new Float32Array(9),
    normals: new Float32Array(9),
    uvs: new Float32Array(6),
    sway: new Float32Array(3),
    indices: new Uint16Array([0, 1, 2]),
  };
  // Cast and receive flags as the buckets set them: both are in the shader build's key.
  const add = (
    geometry: InstancedBufferGeometry,
    material: Material,
    shadows: boolean,
    receive = true,
  ): void => {
    const instances = createInstances(1);
    geometry.setAttribute('instanceA', instances.a);
    geometry.setAttribute('instanceB', instances.b);
    geometry.instanceCount = 1;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = receive;
    geometries.push(geometry);
    meshes.push(mesh);
  };
  for (const m of materials) {
    for (const lod of [0, 1] as const) {
      add(treePartGeometry(empty), m.bark[lod], lod === 0 && castShadows);
      add(treePartGeometry(empty), m.foliageDepth[lod], lod === 0 && castShadows, false);
      add(treePartGeometry(empty), m.foliage[lod], false);
    }
  }
  for (const set of sets) add(impostorGeometry(), set.impostor, false);
  const dispose = (): void => {
    for (const g of geometries) g.dispose();
  };
  const group = createPrecompileGroup(meshes, { onDone: dispose });
  return {
    group,
    dispose: () => {
      if (group.parent) {
        group.removeFromParent();
        dispose();
      }
    },
  };
}
