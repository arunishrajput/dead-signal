import { TREE_TUNING } from '@content/tuning/trees';
import type { ModelKind, PlantKind } from '@content/tuning/undergrowth';
import { UNDERGROWTH_TUNING } from '@content/tuning/undergrowth';
import type { LoadedModel } from '@engine/assets';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { buildPlant, chunksPerSide } from '@engine/procgen';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualitySettings, QualityStore } from '@engine/render/quality';
import { useAssets } from '@game/assets/AssetProvider';
import type { PlayerPose } from '@game/player/pose';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import type { Material } from 'three/webgpu';
import { Box3, BufferAttribute, BufferGeometry, Mesh, Sphere } from 'three/webgpu';
import type { ChunkHub } from './chunk-hub';
import { acquireFoliageAtlas, FOLIAGE_ATLAS_CELLS, releaseFoliageAtlas } from './foliage-texture';
import { createInstances, instancedOver } from './instance-buckets';
import type { LodUniforms } from './instanced-material';
import { createLodUniforms } from './instanced-material';
import { createModelMaterial, createPlantMaterials } from './prop-materials';
import { bakeLod } from './prop-models';
import type { PropDistances, PropPart, PropSet } from './prop-renderer';
import { createPropRenderer } from './prop-renderer';
import type { ScatterChunk, ScatterChunkEntry, ScatterShape } from './scatter-colliders';
import { createScatterColliders } from './scatter-colliders';
import type { SurfaceMap } from './surface-map';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldUndergrowthProps = {
  readonly world: OpenWorld;
  readonly hub: ChunkHub;
  readonly uniforms: WorldUniforms;
  readonly quality: QualityStore;
  readonly pose: PlayerPose;
  readonly surfaces: SurfaceMap;
  /** Called once the models have loaded and the materials exist (they compile behind loading). */
  readonly onReady: () => void;
};

const propLog = log.logger('props');
/** Give up waiting for models after this long: the kinds that loaded show. */
const MODEL_WAIT_MS = 20_000;
const KINDS = Object.entries(UNDERGROWTH_TUNING.kinds);
const KIND_IDS = new Set(KINDS.map(([id]) => id));

function distancesFor(settings: QualitySettings): PropDistances {
  const factor = UNDERGROWTH_TUNING.tierScale[settings.tier];
  const bands: Record<string, { lod0M: number; fadeOutM: number }> = {};
  for (const [id, kind] of KINDS) {
    bands[id] = { lod0M: kind.lods.lod0M * factor, fadeOutM: kind.lods.fadeOutM * factor };
  }
  const d = settings.vegetation.density;
  return {
    bands,
    fadeM: UNDERGROWTH_TUNING.fadeM,
    density: { vegetation: d, props: 0.5 + 0.5 * d },
  };
}

/** A plant's cards as a geometry (with the `sway` weights). */
function plantGeometry(mesh: ReturnType<typeof buildPlant>['foliage']): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  g.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  g.setAttribute('sway', new BufferAttribute(mesh.sway, 1));
  g.setIndex(new BufferAttribute(mesh.indices, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * The open world's undergrowth and props (P5.4): procedural ferns and bushes (cards from the
 * foliage atlas, swaying), and scanned rocks, boulders, logs, stumps and roots (Poly Haven,
 * simplified to budget), drawn from the chunks' scatter with shader instancing
 * (`prop-renderer.ts`), ground-aligned, fading out with distance; pooled colliders on boulders,
 * logs and stumps near the player. Debug: `__DS__.state().props`, `__DS__.props`.
 */
export function WorldUndergrowth(props: WorldUndergrowthProps): null {
  const { world, hub, uniforms, quality, pose, surfaces, onReady } = props;
  const scheduler = useScheduler();
  const assets = useAssets();
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const { world: physics, rapier } = useRapier();

  useEffect(() => {
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    const started = performance.now();
    const settings = quality.getState().settings;
    const initial = distancesFor(settings);
    const atlas = acquireFoliageAtlas(TREE_TUNING.atlas);
    cleanups.push(releaseFoliageAtlas);
    const atlasPx = [
      TREE_TUNING.atlas.cellPx * FOLIAGE_ATLAS_CELLS,
      TREE_TUNING.atlas.cellPx,
    ] as const;
    /** Each kind's own LOD uniforms (their bands differ). */
    const lodsOf = new Map<string, LodUniforms>();
    for (const [id] of KINDS) {
      const band = initial.bands[id];
      if (band) lodsOf.set(id, createLodUniforms(band.lod0M, band.fadeOutM, initial.fadeM));
    }
    const materials: Material[] = [];
    const geometries: BufferGeometry[] = [];
    cleanups.push(() => {
      for (const m of materials) m.dispose();
      for (const g of geometries) g.dispose();
    });

    const plantSet = (id: string, kind: PlantKind, lods: LodUniforms): PropSet => {
      const built = [buildPlant(kind.recipe, 0, id), buildPlant(kind.recipe, 1, id)] as const;
      const mats = createPlantMaterials(
        kind,
        atlas,
        atlasPx,
        TREE_TUNING.atlas.alphaCutoff,
        uniforms.wind.uniforms,
        lods,
        uniforms.wetness,
      );
      materials.push(...mats.color, ...mats.depth);
      const parts = ([0, 1] as const).map((lod) => {
        const geometry = plantGeometry(built[lod].foliage);
        geometries.push(geometry);
        const part: PropPart = {
          geometry,
          material: mats.color[lod],
          prepass: mats.depth[lod],
          shadows: false,
        };
        return [part];
      }) as unknown as readonly [readonly PropPart[], readonly PropPart[]];
      return {
        id,
        lods: parts,
        baseScale: 1,
        centerY: built[0].heightM / 2,
        radius: Math.max(built[0].radiusM, built[0].heightM / 2) + 0.3,
        thinning: 'vegetation',
      };
    };

    const modelSet = (
      id: string,
      kind: ModelKind,
      model: LoadedModel,
      lods: LodUniforms,
    ): { set: PropSet; box: Box3 } => {
      const levels = [model.lods[0], model.lods[1] ?? model.lods[0]] as const;
      const box = new Box3();
      const parts = levels.map((level, lod) => {
        if (!level) return [];
        const band = lod === 0 ? 'lod0' : 'lod1';
        return bakeLod(level).map((baked) => {
          geometries.push(baked.geometry);
          if (lod === 0 && baked.geometry.boundingBox) box.union(baked.geometry.boundingBox);
          const material = createModelMaterial(baked.material, kind, band, lods, uniforms.wetness);
          materials.push(material);
          const part: PropPart = {
            geometry: baked.geometry,
            material,
            shadows: kind.shadows && lod === 0,
          };
          return part;
        });
      }) as unknown as readonly [readonly PropPart[], readonly PropPart[]];
      const sphere = box.getBoundingSphere(new Sphere());
      return {
        set: {
          id,
          lods: parts,
          baseScale: kind.baseScale,
          centerY: sphere.center.y,
          radius: sphere.radius + 0.2,
          thinning: 'props',
        },
        box,
      };
    };

    const modelIds = [
      ...new Set(KINDS.flatMap(([, kind]) => (kind.kind === 'model' ? [kind.asset] : []))),
    ] as AssetId[];
    const held: AssetId[] = [];
    const loads = Promise.allSettled(
      modelIds.map((id) =>
        assets.acquireModel(id).then((model) => {
          held.push(id);
          return [id, model] as const;
        }),
      ),
    );
    cleanups.push(() => {
      for (const id of held) assets.release(id);
    });
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), MODEL_WAIT_MS));

    const start = (loaded: ReadonlyMap<string, LoadedModel>): void => {
      if (cancelled) return;
      const sets: PropSet[] = [];
      const shapes: Record<string, ScatterShape> = {};
      for (const [id, kind] of KINDS) {
        const lods = lodsOf.get(id);
        if (!lods) continue;
        if (kind.kind === 'plant') {
          sets.push(plantSet(id, kind, lods));
          continue;
        }
        const model = loaded.get(kind.asset);
        if (!model) {
          propLog.warn(`${kind.asset} missing: no ${id}`);
          continue;
        }
        const { set, box } = modelSet(id, kind, model, lods);
        sets.push(set);
        if (kind.collider) {
          const surface = id === 'boulder' || id === 'rock' ? 'stone' : 'wood';
          shapes[id] = {
            ...kind.collider,
            offset: [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2],
            scaleBy: kind.baseScale,
            surface,
          };
        }
      }
      const castShadows = quality.getState().settings.shadows.vegetation;
      const renderer = createPropRenderer(sets, initial, castShadows);
      scene.add(renderer.group);
      cleanups.push(() => renderer.dispose());
      const precompile = propPrecompile(sets, castShadows);
      scene.add(precompile.group);
      cleanups.push(precompile.dispose);

      const side = chunksPerSide(world.grid);
      const size = world.grid.chunkSizeM;
      const chunks = new Map<number, ScatterChunkEntry>();
      cleanups.push(
        hub.subscribe({
          apply: (data) => {
            const key = data.cz * side + data.cx;
            const found: Record<string, Float32Array> = {};
            for (const layer of data.scatter ?? []) {
              if (KIND_IDS.has(layer.id)) found[layer.id] = layer.data;
            }
            const known = chunks.get(key)?.instances;
            if (known && [...KIND_IDS].every((id) => known[id] === found[id])) return;
            const entry = {
              x0: data.originX,
              z0: data.originZ,
              size,
              instances: found as ScatterChunk,
            };
            chunks.set(key, entry);
            renderer.setChunk(key, entry.x0, entry.z0, size, entry.instances);
          },
          unload: (cx, cz) => {
            const key = cz * side + cx;
            chunks.delete(key);
            renderer.setChunk(key, 0, 0, size, null);
          },
        }),
      );

      const colliders = createScatterColliders({
        world: physics,
        rapier,
        surfaces,
        shapes,
        radiusM: UNDERGROWTH_TUNING.colliders.radiusM,
        hysteresisM: UNDERGROWTH_TUNING.colliders.hysteresisM,
      });
      cleanups.push(() => colliders.dispose());

      let distances = initial;
      cleanups.push(
        quality.subscribe((state, previous) => {
          if (state.settings === previous.settings) return;
          distances = distancesFor(state.settings);
          for (const [id, lods] of lodsOf) {
            const band = distances.bands[id];
            if (!band) continue;
            lods.lod0M.value = band.lod0M;
            lods.lod1M.value = band.fadeOutM;
          }
          renderer.setDistances(distances);
          renderer.setShadows(state.settings.shadows.vegetation);
        }),
      );

      let visible = true;
      cleanups.push(
        scheduler.register({
          id: 'world.props',
          phase: 'lateUpdate',
          order: 51,
          enabled: true,
          update: () => {
            if (visible) renderer.update(camera);
          },
        }),
        scheduler.register({
          id: 'world.prop-colliders',
          phase: 'lateUpdate',
          tickHz: UNDERGROWTH_TUNING.colliders.hz,
          enabled: true,
          update: () => colliders.update(pose.x, pose.z, chunks, distances.density.props),
        }),
        exposeDebugState('props', () => ({
          ...renderer.stats(),
          kinds: sets.length,
          colliders: colliders.count,
          pooledColliders: colliders.pooled,
        })),
        exposeDebug('props', {
          stats: () => ({ ...renderer.stats(), colliders: colliders.count }),
          visible: (on: boolean) => {
            visible = on;
            renderer.group.visible = on;
          },
          /** Every drawn instance (of kind `id`, or any) within `radiusM` of (x, z): [x, y, z, scale]. */
          near: (x: number, z: number, radiusM: number, id?: string) => {
            const found: [number, number, number, number][] = [];
            for (const chunk of chunks.values()) {
              for (const [kind, list] of Object.entries(chunk.instances)) {
                if (id !== undefined && kind !== id) continue;
                for (let i = 0; i < list.length; i += 8) {
                  if ((list[i + 7] ?? 1) >= distances.density.props) break;
                  const px = list[i] ?? 0;
                  const pz = list[i + 2] ?? 0;
                  if (Math.hypot(px - x, pz - z) <= radiusM) {
                    found.push([px, list[i + 1] ?? 0, pz, list[i + 4] ?? 1]);
                  }
                }
              }
            }
            return found;
          },
          /** The nearest instance of a kind to (x, z): [x, y, z, scale], or null. */
          nearest: (id: string, x: number, z: number) => {
            let best: [number, number, number, number] | null = null;
            let bestD = Number.POSITIVE_INFINITY;
            for (const chunk of chunks.values()) {
              const list = chunk.instances[id];
              if (!list) continue;
              for (let i = 0; i < list.length; i += 8) {
                const d = Math.hypot((list[i] ?? 0) - x, (list[i + 2] ?? 0) - z);
                if (d < bestD) {
                  bestD = d;
                  best = [list[i] ?? 0, list[i + 1] ?? 0, list[i + 2] ?? 0, list[i + 4] ?? 1];
                }
              }
            }
            return best;
          },
        }),
      );
      propLog.info(
        `${sets.length} undergrowth and prop kinds ready (${(performance.now() - started).toFixed(0)} ms)`,
      );
      onReady();
    };

    Promise.race([loads, timeout]).then((results) => {
      const loaded = new Map<string, LoadedModel>();
      for (const r of results ?? [])
        if (r.status === 'fulfilled') loaded.set(r.value[0], r.value[1]);
      start(loaded);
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
    assets,
    scene,
    camera,
    physics,
    rapier,
  ]);

  return null;
}

/** Zero-area meshes with every prop material and its bucket's attribute layout. */
function propPrecompile(
  sets: readonly PropSet[],
  castShadows: boolean,
): {
  group: ReturnType<typeof createPrecompileGroup>;
  dispose(): void;
} {
  const geometries: BufferGeometry[] = [];
  const meshes: Mesh[] = [];
  for (const set of sets) {
    for (const lod of set.lods) {
      for (const part of lod) {
        const empty = new BufferGeometry();
        for (const [name, attribute] of Object.entries(part.geometry.attributes)) {
          const itemSize = (attribute as BufferAttribute).itemSize;
          empty.setAttribute(name, new BufferAttribute(new Float32Array(3 * itemSize), itemSize));
        }
        empty.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2]), 1));
        const add = (material: Material, shadows: boolean, receive: boolean): void => {
          const g = instancedOver(empty);
          const instances = createInstances(1);
          g.setAttribute('instanceA', instances.a);
          g.setAttribute('instanceB', instances.b);
          g.instanceCount = 1;
          const mesh = new Mesh(g, material);
          mesh.castShadow = shadows;
          mesh.receiveShadow = receive;
          geometries.push(g);
          meshes.push(mesh);
        };
        // The cast flag as the buckets set it (it's in the shader build's key).
        if (part.prepass) add(part.prepass, part.shadows && castShadows, false);
        add(part.material, part.prepass ? false : part.shadows && castShadows, true);
        geometries.push(empty);
      }
    }
  }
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
