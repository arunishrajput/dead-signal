import { KIT } from '@content/buildings/kit';
import { KIT_PREFAB } from '@content/levels/kit';
import { POI_PREFABS } from '@content/pois';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import { PREFAB_DEFAULTS } from '@content/schemas/prefab.schema';
import type { LoadedTextureSet } from '@engine/assets';
import { instantiateModel } from '@engine/assets';
import { log } from '@engine/core/log';
import type { System } from '@engine/core/scheduler';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { useAssets } from '@game/assets/AssetProvider';
import { useTextureSets } from '@game/assets/useAsset';
import { batchKit } from '@game/buildings/kit-batch';
import type { PlacedCollider } from '@game/buildings/kit-colliders';
import { placeColliders } from '@game/buildings/kit-colliders';
import type { KitMaterials } from '@game/buildings/kit-materials';
import { createKitMaterials, kitTextureIds } from '@game/buildings/kit-materials';
import { kitShowcase } from '@game/buildings/kit-showcase';
import type { KitSlot } from '@game/buildings/kit-types';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import {
  buildPoi,
  createBuildStats,
  disposePoiBuild,
  runSliced,
} from '@game/buildings/prefab-builder';
import type { SurfaceMap } from '@game/world/surface-map';
import type { AssetId } from '@generated/assets';
import { useRapier } from '@react-three/rapier';
import type { ReactElement, RefObject } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BufferGeometry, Group, Object3D, UniformNode } from 'three/webgpu';
import { Mesh } from 'three/webgpu';

const kitLog = log.logger('kit');
/** Draw what loaded after this long rather than nothing (a texture set failed to load). */
const TEXTURE_WAIT_MS = 15_000;

type KitShowcaseProps = {
  /** The level's markers: where the samples and rows stand. */
  readonly markers: Readonly<Record<string, readonly [number, number, number]>>;
  /** The weather's wetness (P7.5). */
  readonly wetness: UniformNode<'float', number>;
  /** Where the kit's colliders register their surfaces. */
  readonly surfaces: SurfaceMap;
};

/** Cuboids on the Rapier world for placed boxes, each remembering its surface. */
function addBoxColliders(
  world: PhysicsWorld,
  rapier: RapierModule,
  boxes: readonly PlacedCollider[],
  surfaces: SurfaceMap,
): Collider[] {
  return boxes.map((box) => {
    const [x, y, z, w] = box.rotation;
    const c = world.createCollider(
      rapier.ColliderDesc.cuboid(box.half[0], box.half[1], box.half[2])
        .setTranslation(box.center[0], box.center[1], box.center[2])
        .setRotation({ x, y, z, w })
        .setCollisionGroups(COLLISION.worldStatic),
    );
    surfaces.set(c.handle, box.surface);
    return c;
  });
}

/**
 * `?level=kit` (P10.1, ARCHITECTURE §10.4): every kit piece in rows and three assembled samples,
 * batched into one mesh per surface slot (`batchKit`) with the shared slot materials
 * (`createKitMaterials`) and the pieces' colliders made straight on the Rapier world; and the
 * P10.2 test prefab, built by the time-sliced POI builder (`usePrefabShowcase`). Must sit inside
 * `<Physics>`. Debug: `__DS__.kit.stats()` → `{ ready, pieces, draws, triangles, colliders,
 * perSlot }`, `__DS__.kit.visible(on)`; `__DS__.state().kit`; `__DS__.prefab.stats()`.
 */
export function KitShowcase({ markers, wetness, surfaces }: KitShowcaseProps): ReactElement | null {
  const { world, rapier } = useRapier();
  const placed = useMemo(() => kitShowcase(markers), [markers]);
  const geometries = useMemo(() => batchKit(placed), [placed]);
  useEffect(
    () => () => {
      for (const g of Object.values(geometries)) g.dispose();
    },
    [geometries],
  );

  // Materials once every texture set has loaded (or the wait ran out): one compile per slot.
  const ids = useMemo(() => kitTextureIds() as AssetId[], []);
  const sets = useTextureSets(ids);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), TEXTURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const loaded = sets.every((s) => s !== null);
  const materials = useMemo((): KitMaterials | null => {
    if (!loaded && !timedOut) return null;
    const textures = new Map<string, LoadedTextureSet>();
    ids.forEach((id, i) => {
      const set = sets[i];
      if (set) textures.set(id, set);
      else kitLog.warn(`${id} missing: its slot draws flat`);
    });
    return createKitMaterials({ textures, wetness });
  }, [loaded, timedOut, ids, sets, wetness]);
  useEffect(() => () => materials?.dispose(), [materials]);

  useEffect(() => {
    const colliders = addBoxColliders(world, rapier, placeColliders(placed), surfaces);
    kitLog.info(`${placed.length} pieces, ${colliders.length} colliders`);
    return () => {
      for (const c of colliders) surfaces.delete(c.handle);
      removeColliders(world, colliders);
    };
  }, [placed, world, rapier, surfaces]);

  const group = useRef<Group>(null);
  useEffect(() => {
    const perSlot = Object.fromEntries(
      Object.entries(geometries).map(([slot, g]) => [slot, (g.getIndex()?.count ?? 0) / 3]),
    );
    const stats = () => ({
      ready: materials !== null,
      pieces: placed.length,
      draws: materials ? Object.keys(geometries).length : 0,
      triangles: Object.values(perSlot).reduce((n, t) => n + t, 0),
      colliders: placed.reduce((n, p) => n + p.piece.colliders.length, 0),
      perSlot,
    });
    const removers = [
      exposeDebugState('kit', stats),
      exposeDebug('kit', {
        stats,
        visible: (on: boolean) => {
          if (group.current) group.current.visible = on;
        },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [geometries, placed, materials]);

  const prefab = useRef<Group>(null);
  usePrefabShowcase(markers, materials, prefab, surfaces);

  if (!materials) return null;
  return (
    <>
      <group ref={group} name="kit">
        {KIT_SLOTS.map((slot) => (
          <KitMesh key={slot} slot={slot} geometry={geometries[slot]} materials={materials} />
        ))}
      </group>
      <group ref={prefab} name="kit:prefab" />
    </>
  );
}

/**
 * The P10.2 test prefab at the level's `prefab` marker: once the kit materials exist (the level
 * has loaded), a `streaming` system runs `buildPoi` within `PREFAB_DEFAULTS.buildBudgetMs` a frame
 * (`runSliced`), then creates the colliders once,
 * hangs one mesh per slot (shell and interior) with the kit materials in `group` and loads the
 * props as plain models (no instancing yet: P10.3 decides). All imperative, so no React state is
 * written from the frame loop. `__DS__.prefab.stats()` → the build's stats plus `done`, `shown`,
 * `rooms`, `doors`, `props` (models shown), `draws`, `bounds`.
 */
function usePrefabShowcase(
  markers: KitShowcaseProps['markers'],
  materials: KitMaterials | null,
  group: RefObject<Group | null>,
  surfaces: SurfaceMap,
): void {
  const { world, rapier } = useRapier();
  const scheduler = useScheduler();
  const assets = useAssets();
  const materialsRef = useRef(materials);
  const meshes = useRef<Mesh[]>([]);

  // New materials (the old ones are disposed): repoint the meshes already hung.
  useEffect(() => {
    materialsRef.current = materials;
    if (!materials) return;
    // `userData.slot` is set when the mesh is hung.
    for (const m of meshes.current) m.material = materials.materials[m.userData.slot as KitSlot];
  }, [materials]);

  useEffect(() => {
    const prefab = POI_PREFABS[KIT_PREFAB.poi];
    const at = markers[KIT_PREFAB.marker];
    if (!prefab || !at) return;
    const origin = { x: at[0], y: at[1], z: at[2], yawDeg: KIT_PREFAB.yawDeg };
    const budgetMs = PREFAB_DEFAULTS.buildBudgetMs;
    const stats = createBuildStats();
    const job = buildPoi(prefab, origin, KIT, stats);
    let build: PoiBuild | null = null;
    let colliders: Collider[] = [];
    const props: Object3D[] = [];
    const held: AssetId[] = [];
    let settled = 0;
    let live = true;
    const hung = meshes.current;

    const finish = (b: PoiBuild): void => {
      colliders = addBoxColliders(world, rapier, b.colliders, surfaces);
      kitLog.info(
        `${b.poi}: ${b.stats.pieces} pieces in ${b.stats.slices} slices, ` +
          `${b.stats.totalMs.toFixed(2)} ms (slice max ${b.stats.maxSliceMs.toFixed(2)} ms), ` +
          `${colliders.length} colliders`,
      );
      if (b.stats.maxStepMs > budgetMs) {
        kitLog.warn(`${b.poi}: one step took ${b.stats.maxStepMs.toFixed(2)} ms (> ${budgetMs})`);
      }
      for (const p of b.props) {
        const id = p.asset as AssetId; // the schema's mdl/<name>; a missing one fails to load
        assets.acquireModel(id).then(
          (model) => {
            if (!live) {
              assets.release(id);
              return;
            }
            held.push(id);
            const object = instantiateModel(model);
            p.matrix.decompose(object.position, object.quaternion, object.scale);
            object.traverse((o) => {
              if (o instanceof Mesh) {
                o.castShadow = true;
                o.receiveShadow = true;
              }
            });
            props.push(object);
            settled++;
          },
          (error: unknown) => {
            settled++;
            kitLog.error(`prop ${id} failed to load`, error);
          },
        );
      }
    };

    let added = 0;
    const system: System = {
      id: 'kit.prefab',
      phase: 'streaming',
      enabled: true,
      update: () => {
        // Built once the level has loaded (its materials are made), as P10.3 builds in play.
        if (!build) {
          if (!materialsRef.current) return;
          const r = runSliced(job, budgetMs, undefined, stats);
          if (!r.done) return;
          build = r.value;
          finish(build);
        }
        const target = group.current;
        const mats = materialsRef.current;
        if (!target || !mats) return;
        if (hung.length === 0) {
          for (const [layer, geometries] of [
            ['shell', build.shell],
            ['interior', build.interior],
          ] as const) {
            for (const slot of KIT_SLOTS) {
              const geometry = geometries[slot];
              if (!geometry) continue;
              const mesh = new Mesh(geometry, mats.materials[slot]);
              mesh.name = `prefab:${layer}:${slot}`;
              mesh.userData.slot = slot;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              target.add(mesh);
              hung.push(mesh);
            }
          }
        }
        while (added < props.length) target.add(props[added++] as Object3D);
        if (settled === build.props.length) system.enabled = false;
      },
    };
    const removers = [
      scheduler.register(system),
      exposeDebug('prefab', {
        stats: () => ({
          ...stats,
          done: build !== null,
          shown: hung.length > 0,
          rooms: build?.rooms.length ?? 0,
          doors: build?.doors.length ?? 0,
          props: added,
          draws: hung.length,
          bounds: build?.bounds ?? null,
        }),
      }),
      exposeDebugState('prefab', () => ({ done: build !== null, ...stats })),
    ];
    return () => {
      live = false;
      for (const remove of removers) remove();
      for (const m of hung) m.removeFromParent();
      hung.length = 0;
      for (const p of props) p.removeFromParent();
      for (const id of held) assets.release(id);
      for (const c of colliders) surfaces.delete(c.handle);
      removeColliders(world, colliders);
      // An unfinished job holds no GPU resources (geometries are made by its last steps).
      if (build) disposePoiBuild(build);
    };
  }, [markers, world, rapier, surfaces, scheduler, assets, group]);
}

type KitMeshProps = {
  readonly slot: KitSlot;
  readonly geometry: BufferGeometry | undefined;
  readonly materials: KitMaterials;
};

function KitMesh({ slot, geometry, materials }: KitMeshProps): ReactElement | null {
  if (!geometry) return null;
  return (
    <mesh
      name={`kit:${slot}`}
      geometry={geometry}
      material={materials.materials[slot]}
      castShadow
      receiveShadow
    />
  );
}
