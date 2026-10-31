import { KIT } from '@content/buildings/kit';
import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import type { LoadedTextureSet } from '@engine/assets';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { queryGroups } from '@engine/physics/groups';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualityStore } from '@engine/render/quality';
import { useAssets } from '@game/assets/AssetProvider';
import { buildKitPiece } from '@game/buildings/kit';
import type { KitMaterials } from '@game/buildings/kit-materials';
import { createKitMaterials, kitTextureIds } from '@game/buildings/kit-materials';
import type { KitSlot } from '@game/buildings/kit-types';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import {
  buildPoi,
  createBuildStats,
  disposePoiBuild,
  runSliced,
} from '@game/buildings/prefab-builder';
import type { PoiOrigin } from '@game/buildings/prefab-expand';
import { expandPrefab } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { GameInput } from '@game/input/game-input';
import type { PlayerPose } from '@game/player/pose';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useState } from 'react';
import { uniform } from 'three/tsl';
import type { Material } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three/webgpu';
import type { StreamedPoi } from './buildings-streamer';
import {
  createStreamedPoi,
  everyWithin,
  nextToBuild,
  setBuiltBounds,
  updateStreamedPoi,
  viewDistanceM,
} from './buildings-streamer';
import { createDoorRegistry, registerDoorSystems } from './door-system';
import type { PoiColliders } from './poi-colliders';
import { createPoiColliders } from './poi-colliders';
import type { MergedProps, PropLook } from './poi-props';
import {
  createPropMaterial,
  disposeMergedProps,
  loadPropModels,
  mergePoiProps,
  propCastsShadow,
  withPropBounds,
} from './poi-props';
import type { SurfaceMap } from './surface-map';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

const buildingsLog = log.logger('buildings');
const T = BUILDINGS_TUNING;
/** `castDown` (debug) sees the static world only: not the player's capsule. */
const STATIC = queryGroups(['WORLD_STATIC']);
const CAST_RANGE_M = 4000;

type WorldBuildingsProps = {
  readonly world: OpenWorld;
  readonly pose: PlayerPose;
  readonly quality: QualityStore;
  readonly surfaces: SurfaceMap;
  readonly uniforms: WorldUniforms;
  /** The game's bus and the player's input, for the doors (P10.4). */
  readonly events: GameEventBus;
  readonly input: GameInput;
  /** Every POI within view distance of the spawn is built, with its near colliders. */
  readonly onReady: () => void;
};

/** What the sliced job hands over: the build, its merged props, its colliders. */
type Built = {
  readonly build: PoiBuild;
  readonly props: MergedProps;
  readonly boxes: ReturnType<typeof withPropBounds>;
};

type Entry = {
  readonly poi: string;
  readonly prefab: PoiPrefab;
  readonly origin: PoiOrigin;
  readonly stream: StreamedPoi;
  readonly stats: ReturnType<typeof createBuildStats>;
  job: Generator<void, Built, void> | null;
  built: Built | null;
  shell: Group | null;
  interior: Group | null;
  /** Meshes in `interior`: their `userData.fade` follows the POI's. */
  faded: Mesh[];
  colliders: PoiColliders | null;
  /** Last fade written to the interior meshes. */
  fade: number;
  bytes: number;
  /** Longest frame of this POI's build after the loading screen, and collider creation. */
  playSliceMaxMs: number;
  activateMs: number;
};

const geometryBytes = (g: BufferGeometry): number => {
  let n = g.getIndex()?.array.byteLength ?? 0;
  for (const a of Object.values(g.attributes)) n += a.array.byteLength;
  return n;
};

/** The kit slots a prefab's interior layer draws (partitions, indoor pieces), for the warm-up. */
function interiorSlots(prefab: PoiPrefab): Set<KitSlot> {
  const slots = new Set<KitSlot>();
  for (const job of expandPrefab(prefab, { x: 0, y: 0, z: 0, yawDeg: 0 }).jobs) {
    if (job.layer !== 'interior') continue;
    for (const slot of Object.keys(buildKitPiece(job.spec, KIT.dims, KIT.surfaces).parts)) {
      slots.add(slot as KitSlot);
    }
  }
  return slots;
}

/** Whether a prefab has any door with a leaf (`state` other than `none`). */
function hasDoors(prefab: PoiPrefab): boolean {
  return expandPrefab(prefab, { x: 0, y: 0, z: 0, yawDeg: 0 }).doors.length > 0;
}

/** A zero-area indexed triangle with the given float attributes (warm-up stand-ins). */
function standInGeometry(attributes: Readonly<Record<string, number>>): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, size] of Object.entries(attributes)) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  }
  g.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  return g;
}

/**
 * The POIs in the open world (P10.3, ARCHITECTURE §10.4): every layout POI with a prefab
 * (`POI_PREFABS`) is built time-sliced (`buildPoi` + `runSliced` in the `world.buildings`
 * streaming system: `BUILDINGS_TUNING.budgetMs`, more behind the loading screen) once the player
 * comes within view distance + a margin, and stays built. From the view distance in its shell
 * shows (kit slots with the shared materials, exterior props, wet); within `nearM` its interior
 * (partitions, interior props: a faded, dry material set) dissolves in over `fadeM`, and its
 * colliders exist (created the first time, parked below the world when it leaves). Props are drawn
 * merged, one mesh per material per layer. Doors (P10.4, `door-system.ts`): each POI's leaves hang
 * in its shell (partition doors in its interior), their bodies come and go with its colliders.
 * Everything a POI can draw compiles behind the loading screen (a stand-in mesh per material).
 * Debug: `__DS__.buildings.{stats, poi, castDown, visible}`, `__DS__.state().buildings`, an
 * overlay line; `__DS__.doors`, `__DS__.state().doors`.
 */
export function WorldBuildings(props: WorldBuildingsProps): null {
  const { world, pose, quality, surfaces, uniforms, events, input, onReady } = props;
  const assets = useAssets();
  const scene = useThree((s) => s.scene);
  const scheduler = useScheduler();
  const { world: physics, rapier } = useRapier();
  // The doors' use ray looks from the player's eye: pinned at mount (ARCHITECTURE §18).
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    let live = true;
    const started = performance.now();
    const root = new Group();
    root.name = 'buildings';
    scene.add(root);

    const entries: Entry[] = [];
    // The layout's ids are plain strings; most POIs have no prefab yet.
    const prefabs: Readonly<Record<string, PoiPrefab | undefined>> = POI_PREFABS;
    for (const poi of world.layout.pois) {
      const prefab = prefabs[poi.id];
      if (!prefab) continue;
      const [x, z] = poi.position;
      entries.push({
        poi: poi.id,
        prefab,
        origin: { x, y: world.terrain.height(x, z), z, yawDeg: poi.yawDeg },
        stream: createStreamedPoi(poi.id, x, z, poi.pad?.radiusM ?? T.defaultRadiusM),
        stats: createBuildStats(),
        job: null,
        built: null,
        shell: null,
        interior: null,
        faded: [],
        colliders: null,
        fade: -1,
        bytes: 0,
        playSliceMaxMs: 0,
        activateMs: 0,
      });
    }
    const streams = entries.map((e) => e.stream);
    const byStream = new Map(entries.map((e) => [e.stream, e]));
    // Every built POI's doors (P10.4): leaves on kinematic bodies, keyed by EntityId.
    const doors = createDoorRegistry({
      world: physics,
      rapier,
      surfaces,
      events,
      user: pose,
      parkDropM: T.parkDropM,
    });

    // The kit's texture sets: two material sets once they're in (or the wait ran out).
    const textureIds = kitTextureIds() as AssetId[];
    const textures = new Map<string, LoadedTextureSet>();
    const heldTextures: AssetId[] = [];
    let kits: { shell: KitMaterials; interior: KitMaterials } | null = null;
    const textureLoads = Promise.allSettled(
      textureIds.map((id) =>
        assets.acquireTextureSet(id).then((set) => {
          if (!live) {
            assets.release(id);
            return;
          }
          heldTextures.push(id);
          textures.set(id, set);
        }),
      ),
    );
    const textureWait = new Promise<void>((resolve) => setTimeout(resolve, T.waitMs.textures));
    Promise.race([textureLoads, textureWait]).then(() => {
      if (!live) return;
      for (const id of textureIds) {
        if (!textures.has(id)) buildingsLog.warn(`${id} missing: its kit slot draws flat`);
      }
      kits = {
        shell: createKitMaterials({ textures, wetness: uniforms.wetness }),
        // Interiors stay dry (exposure 0 anyway): no wetness nodes.
        interior: createKitMaterials({ textures, wetness: null, fade: true }),
      };
    });

    // Every distinct prop model the placed prefabs use, loaded once.
    const propIds = [...new Set(entries.flatMap((e) => e.prefab.props.map((p) => p.asset)))];
    const models = loadPropModels(
      propIds,
      (id) => assets.acquireModel(id as AssetId),
      (id) => assets.release(id as AssetId),
      (id, error) => buildingsLog.error(`prop ${id} failed to load`, error),
    );
    const modelsReady = (): boolean =>
      models.settled || performance.now() - started > T.waitMs.models;

    // Prop materials by name, shared by every POI and both layers (one compile each).
    const flame = uniform(T.props.flame.intensity);
    const propMaterials = new Map<string, Material>();
    const propMaterial = (name: string, look: PropLook): Material => {
      let m = propMaterials.get(name);
      if (!m) {
        m = createPropMaterial({ name, look, tuning: T.props, wetness: uniforms.wetness, flame });
        propMaterials.set(name, m);
      }
      return m;
    };

    // Warm-up: one stand-in per material a POI can draw, compiled behind the loading screen.
    let precompile: Group | null = null;
    const standIns: BufferGeometry[] = [];
    const disposeStandIns = (): void => {
      for (const g of standIns) g.dispose();
      standIns.length = 0;
    };
    const warm = (k: { shell: KitMaterials; interior: KitMaterials }): void => {
      const kitGeometry = standInGeometry({
        position: 3,
        normal: 3,
        uv: 2,
        exposure: 1,
        paint: 4,
        ground: 1,
      });
      const propGeometry = standInGeometry({ position: 3, normal: 3, color: 3 });
      standIns.push(kitGeometry, propGeometry);
      const meshes: Mesh[] = [];
      const add = (geometry: BufferGeometry, material: Material, cast: boolean): void => {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.userData.fade = 1;
        meshes.push(mesh);
      };
      for (const slot of KIT_SLOTS) add(kitGeometry, k.shell.materials[slot], true);
      const inside = new Set<KitSlot>();
      for (const e of entries) for (const slot of interiorSlots(e.prefab)) inside.add(slot);
      // Partition doors' leaves draw with the interior set's wood (door-system.ts).
      if (entries.some((e) => hasDoors(e.prefab))) inside.add('wood');
      for (const slot of inside) add(kitGeometry, k.interior.materials[slot], true);
      const warmed = new Set<string>();
      for (const e of entries) {
        for (const p of e.prefab.props) {
          for (const part of models.models.get(p.asset)?.parts ?? []) {
            if (warmed.has(part.name)) continue;
            warmed.add(part.name);
            add(propGeometry, propMaterial(part.name, part.look), propCastsShadow(part.name));
          }
        }
      }
      precompile = createPrecompileGroup(meshes, { onDone: disposeStandIns });
      scene.add(precompile);
      buildingsLog.info(`warming ${meshes.length} materials`);
    };

    /** Hangs a finished POI's meshes and makes its collider set (created when it goes near). */
    const finish = (
      e: Entry,
      b: Built,
      k: { shell: KitMaterials; interior: KitMaterials },
    ): void => {
      e.built = b;
      setBuiltBounds(e.stream, b.build.bounds);
      const shell = new Group();
      shell.name = `${e.poi}:shell`;
      const interior = new Group();
      interior.name = `${e.poi}:interior`;
      const hang = (group: Group, geometry: BufferGeometry, material: Material, cast: boolean) => {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.name = `${group.name}:${material.name}`;
        group.add(mesh);
        e.bytes += geometryBytes(geometry);
        return mesh;
      };
      for (const slot of KIT_SLOTS) {
        const g = b.build.shell[slot];
        if (g) hang(shell, g, k.shell.materials[slot], true);
        const i = b.build.interior[slot];
        if (i) e.faded.push(hang(interior, i, k.interior.materials[slot], true));
      }
      for (const m of b.props.meshes) {
        const look = b.props.looks.get(m.name);
        if (!look) continue;
        const material = propMaterial(m.name, look);
        const mesh = hang(
          m.layer === 'interior' ? interior : shell,
          m.geometry,
          material,
          propCastsShadow(m.name),
        );
        // Interior props stay dry and fade with the interior; exterior ones keep fade 1.
        mesh.userData.wet = m.layer === 'interior' ? 0 : 1;
        if (m.layer === 'interior') e.faded.push(mesh);
      }
      const leaves = doors.addPoi(e.poi, b.build.doors, b.build.rooms, {
        shell: k.shell.materials.wood,
        interior: k.interior.materials.wood,
      });
      for (const m of leaves.shell) shell.add(m);
      for (const m of leaves.interior) {
        interior.add(m);
        e.faded.push(m);
      }
      shell.visible = false;
      interior.visible = false;
      root.add(shell, interior);
      e.shell = shell;
      e.interior = interior;
      e.colliders = createPoiColliders({
        world: physics,
        rapier,
        surfaces,
        boxes: b.boxes,
        parkDropM: T.parkDropM,
      });
      const s = e.stats;
      buildingsLog.info(
        `${e.poi}: ${s.pieces} pieces, ${s.triangles + b.props.triangles} triangles ` +
          `(${b.props.triangles} props), ${s.slices} slices, ${s.totalMs.toFixed(1)} ms ` +
          `(slice max ${s.maxSliceMs.toFixed(2)} ms), ${(e.bytes / 1024).toFixed(0)} KiB, ` +
          `${b.boxes.length} colliders`,
      );
      if (b.props.missing > 0) buildingsLog.warn(`${e.poi}: ${b.props.missing} props not drawn`);
    };

    function* poiJob(e: Entry): Generator<void, Built, void> {
      const build = yield* buildPoi(e.prefab, e.origin, KIT, e.stats);
      const merged = yield* mergePoiProps(build.props, models.models);
      return { build, props: merged, boxes: withPropBounds(build, e.prefab, models.models) };
    }

    /** Shows the tier: shell, interior fade, colliders. */
    const apply = (e: Entry): void => {
      if (!e.shell || !e.interior) return;
      const { tier, fade } = e.stream;
      e.shell.visible = tier !== 'hidden';
      e.interior.visible = fade > 0;
      if (fade !== e.fade) {
        e.fade = fade;
        for (const m of e.faded) m.userData.fade = fade;
      }
      const c = e.colliders;
      if (!c) return;
      if (tier === 'near' && c.state !== 'active') {
        const t0 = performance.now();
        c.activate();
        doors.activate(e.poi);
        e.activateMs = Math.max(e.activateMs, performance.now() - t0);
      } else if (tier !== 'near' && c.state === 'active') {
        c.park();
        doors.park(e.poi);
      }
    };

    let building: Entry | null = null;
    let ready = false;
    const isStarted = (s: StreamedPoi): boolean => (byStream.get(s)?.job ?? null) !== null;
    const spawnReady = (s: StreamedPoi): boolean => {
      const e = byStream.get(s);
      return !!e?.built && (s.tier !== 'near' || e.colliders?.state === 'active');
    };

    const removers = [
      registerDoorSystems(scheduler, doors, { world: physics, rapier, input, camera }),
      scheduler.register({
        id: 'world.buildings',
        phase: 'streaming',
        enabled: true,
        update: () => {
          const viewM = viewDistanceM(
            quality.getState().settings.viewDistanceRings,
            world.layout.chunkSizeM,
          );
          for (const s of streams) updateStreamedPoi(s, pose.x, pose.z, viewM, T);
          const k = kits;
          if (!k || !modelsReady()) return;
          if (!precompile) warm(k);
          if (!building) {
            const next = nextToBuild(streams, isStarted, viewM, T);
            const e = next ? byStream.get(next) : undefined;
            if (e) {
              e.job = poiJob(e);
              building = e;
            }
          }
          const e = building;
          if (e?.job) {
            const t0 = performance.now();
            const budget = ready ? T.budgetMs.play : T.budgetMs.loading;
            const r = runSliced(e.job, budget, undefined, e.stats);
            if (r.done) {
              finish(e, r.value, k);
              building = null;
            }
            if (ready) e.playSliceMaxMs = Math.max(e.playSliceMaxMs, performance.now() - t0);
          }
          for (const e of entries) apply(e);
          if (!ready && everyWithin(streams, viewM, spawnReady)) {
            ready = true;
            buildingsLog.info(
              `ready: ${entries.filter((e) => e.built).length} of ${entries.length} POIs built ` +
                `(${(performance.now() - started).toFixed(0)} ms)`,
            );
            onReady();
          }
        },
      }),
    ];

    const stats = () =>
      entries.map((e) => ({
        poi: e.poi,
        tier: e.stream.tier,
        built: e.built !== null,
        slices: e.stats.slices,
        maxSliceMs: e.stats.maxSliceMs,
        maxStepMs: e.stats.maxStepMs,
        playSliceMaxMs: e.playSliceMaxMs,
        totalMs: e.stats.totalMs,
        triangles: e.stats.triangles + (e.built?.props.triangles ?? 0),
        draws:
          (e.shell?.visible ? e.shell.children.length : 0) +
          (e.interior?.visible ? e.interior.children.length : 0),
        colliders: { active: e.colliders?.active ?? 0, parked: e.colliders?.parked ?? 0 },
        activateMs: e.activateMs,
        distanceM: e.stream.distanceM,
        fade: e.stream.fade,
        bytes: e.bytes,
        props: e.built
          ? { meshes: e.built.props.meshes.length, missing: e.built.props.missing }
          : null,
      }));
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    removers.push(
      exposeDebugState('buildings', () => ({
        ready,
        pois: entries.length,
        built: entries.filter((e) => e.built).length,
        near: entries.filter((e) => e.stream.tier === 'near').map((e) => e.poi),
        building: building?.poi ?? null,
      })),
      exposeDebug('buildings', {
        stats,
        /** A built POI's origin, bounds, rooms (id, min, max) and markers (world space). */
        poi: (id: string) => {
          const e = entries.find((x) => x.poi === id);
          const b = e?.built?.build;
          if (!e || !b) return null;
          return {
            origin: e.origin,
            bounds: b.bounds,
            rooms: b.rooms.map((r) => ({ id: r.id, min: r.min, max: r.max })),
            markers: Object.fromEntries(
              Object.entries(b.markers).map(([name, m]) => [name, m.position]),
            ),
          };
        },
        /** The top surface under (x, z): its height, surface and whether a building owns it. */
        castDown: (x: number, z: number, fromY = 2000) => {
          ray.origin = { x, y: fromY, z };
          const hit = physics.castRay(ray, CAST_RANGE_M, true, undefined, STATIC);
          if (!hit) return null;
          const handle = hit.collider.handle;
          return {
            y: fromY - hit.timeOfImpact,
            surface: surfaces.get(handle, x, z),
            building: entries.some((e) => e.colliders?.owns(handle) ?? false),
          };
        },
        visible: (on: boolean) => {
          root.visible = on;
        },
        /** The flames' glow (P10.5 drives it). */
        flame: (v: number) => {
          flame.value = v;
        },
      }),
      registerOverlayLine('buildings', () => {
        const near = entries.find((e) => e.stream.tier === 'near');
        const built = entries.filter((e) => e.built).length;
        return near
          ? `buildings ${built} built · ${near.poi} ${near.stream.distanceM.toFixed(0)} m, fade ${near.stream.fade.toFixed(2)}, colliders ${near.colliders?.active ?? 0}`
          : `buildings ${built} built${building ? ` · building ${building.poi}` : ''}`;
      }),
    );

    return () => {
      live = false;
      for (const remove of removers) remove();
      root.removeFromParent();
      doors.dispose();
      for (const e of entries) {
        e.colliders?.dispose();
        if (e.built) {
          disposePoiBuild(e.built.build);
          disposeMergedProps(e.built.props);
        }
      }
      // An unfinished job holds no GPU resources yet; let it go.
      precompile?.removeFromParent();
      disposeStandIns();
      kits?.shell.dispose();
      kits?.interior.dispose();
      for (const m of propMaterials.values()) m.dispose();
      models.release();
      for (const id of heldTextures) assets.release(id);
    };
  }, [
    world,
    pose,
    quality,
    surfaces,
    uniforms,
    events,
    input,
    camera,
    onReady,
    assets,
    scene,
    scheduler,
    physics,
    rapier,
  ]);

  return null;
}
