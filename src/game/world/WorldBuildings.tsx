import { KIT } from '@content/buildings/kit';
import { ITEMS } from '@content/items/items';
import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';
import type { ItemId } from '@content/schemas/item.schema';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import type { LoadedTextureSet } from '@engine/assets';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { queryGroups } from '@engine/physics/groups';
import { RENDER_LAYERS } from '@engine/render/layers';
import type { LightManager } from '@engine/render/light-manager';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualityStore } from '@engine/render/quality';
import type { Shelters } from '@engine/render/shelters';
import type { LevelNavHooks } from '@game/ai/nav/level-nav';
import { footprintOverlaps } from '@game/ai/nav/level-nav';
import { useAssets } from '@game/assets/AssetProvider';
import type { AmbientVolumes } from '@game/atmosphere/ambient-volumes';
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
import { decalKey, expandPrefab } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import { registerSpots } from '@game/interaction/spots';
import { registerContainers } from '@game/items/containers';
import type { InventoryService } from '@game/items/inventory-service';
import { createPickups } from '@game/items/pickups';
import type { PlayerPose } from '@game/player/pose';
import type { WorldDeltasStore } from '@game/stores/world-deltas.store';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef, useState } from 'react';
import { uniform } from 'three/tsl';
import type { Material } from 'three/webgpu';
import {
  BufferAttribute,
  BufferGeometry,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  Vector3,
} from 'three/webgpu';
import type { StreamedPoi } from './buildings-streamer';
import {
  createStreamedPoi,
  everyWithin,
  nextToBuild,
  setBuiltBounds,
  updateStreamedPoi,
  viewDistanceM,
} from './buildings-streamer';
import type { DoorRegistry } from './door-system';
import { createDoorRegistry, insideRoom, registerDoorSystems } from './door-system';
import type { PoiColliders } from './poi-colliders';
import { createPoiColliders } from './poi-colliders';
import type { DecalAtlas, DecalFace, DecalFonts } from './poi-decals';
import { createDecalAtlas, createDecalMaterial, DECAL_FONTS, decalGeometry } from './poi-decals';
import type { PoiInterior } from './poi-interiors';
import { createGlowMaterial, createPoiInterior } from './poi-interiors';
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
const DEG = Math.PI / 180;
const _eye = new Vector3();
const _viewProjection = new Matrix4();
const _frustum = new Frustum();
const _scale = { ambient: 1, environment: 1 };

/** The items that unlock a door (P11.10: keys, by their `unlocks`). */
function keysFor(doorId: string): ItemId[] {
  const out: ItemId[] = [];
  for (const def of ITEMS.values()) if (def.unlocks.includes(doorId)) out.push(def.id);
  return out;
}

type WorldBuildingsProps = {
  readonly world: OpenWorld;
  readonly pose: PlayerPose;
  readonly quality: QualityStore;
  readonly surfaces: SurfaceMap;
  readonly uniforms: WorldUniforms;
  /** The game's bus and the interaction registry: the doors (P10.4), the POIs' spots (P11.1). */
  readonly events: GameEventBus;
  readonly interactables: InteractableRegistry;
  /** Where the POIs' pickups go when picked up (P11.3). */
  readonly inventory: InventoryService;
  /** How the player changed the world (P11.10): taken pickups, unlocked doors, emptied containers. */
  readonly deltas: WorldDeltasStore;
  /** Doors the story bars from the other side now (P16.1): no key opens them. */
  readonly doorBarred?: ((doorId: string) => boolean) | undefined;
  /**
   * Where rooms dim the sky's fill and name their reverb, roofs keep the rain off and lamps
   * light (P10.5).
   */
  readonly ambient: AmbientVolumes;
  readonly shelters: Shelters;
  readonly lights: LightManager;
  /** The navmesh (P13.1): told when POIs' colliders come and go, and given the doors. */
  readonly nav?: LevelNavHooks;
  /** Hide spots (P13.7): each built POI's join (they become `hide` interactables). */
  readonly hideSpots?: {
    addPoi(poi: string, spots: PoiBuild['hideSpots']): void;
    removePoi(poi: string): void;
  };
  /** Where the door registry is published (P13.7: creatures open doors at their links). */
  readonly doorsPort?: { current: DoorRegistry | null };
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
  job: Generator<void, void, void> | null;
  built: Built | null;
  /** Takes its interactable spots out of the registry (P11.1). */
  spots: (() => void) | null;
  shell: Group | null;
  interior: Group | null;
  /** Meshes in `interior`: their `userData.fade` follows the POI's. */
  faded: Mesh[];
  /**
   * Interior meshes, props that cast and partition doors' leaves: on `RENDER_LAYERS.interior`, out
   * of the sun's cascades; they cast shadows only while the camera is in one of the POI's rooms
   * (the torch's and the lamps').
   */
  casters: Mesh[];
  casting: boolean;
  /** Debug: holds `casting` (null: from inside only). */
  castPin: boolean | null;
  /**
   * Outside doors' leaves: they plug holes in the walls, so they cast while near (a shut door
   * keeps the sun out and the lamps in) and not beyond (P10.4's 8 shadow draws at the shell tier),
   * into the sun's near cascades only (`RENDER_LAYERS.plug`), and only within the sun's reach plus
   * `T.leafShadowM` (P18.1).
   */
  leaves: Mesh[];
  /** The shell's casters: off while the POI is out of the sun's reach (`T.sunShadowM`). */
  sunCasters: Mesh[];
  sunCasting: boolean;
  /** Rooms, shelters, lamps and the view test (P10.5). */
  view: PoiInterior | null;
  /** The bulbs' and tubes' glow, shown while near. */
  glow: Mesh | null;
  /** The merged flame props per layer (their lamp drives them). */
  flames: { interior: Mesh | null; exterior: Mesh | null };
  /** Its decals' meshes' geometry (P10.6), one per layer at most. */
  decals: BufferGeometry[];
  colliders: SteppedColliders | null;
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

/** A POI's colliders that can also come into place a part at a time. */
type SteppedColliders = PoiColliders & {
  /** Puts the next part in place; returns the state after (`active` with the last). */
  step(): PoiColliders['state'];
  /** Any part is in place: `park` has something to do. */
  readonly started: boolean;
};

/** `createPoiColliders` per `perStep` boxes, behind one `PoiColliders`. */
function createSteppedColliders(
  options: Parameters<typeof createPoiColliders>[0],
  perStep: number,
): SteppedColliders {
  const parts: PoiColliders[] = [];
  for (let i = 0; i < options.boxes.length; i += perStep) {
    parts.push(createPoiColliders({ ...options, boxes: options.boxes.slice(i, i + perStep) }));
  }
  let placed = 0;
  let complete = false;
  let parked = false;
  const sum = (key: 'active' | 'parked'): number => parts.reduce((n, p) => n + p[key], 0);
  const state = (): PoiColliders['state'] => {
    if (complete) return 'active';
    return parked ? 'parked' : 'none';
  };
  const step = (): PoiColliders['state'] => {
    parts[placed]?.activate();
    placed = Math.min(parts.length, placed + 1);
    complete = placed === parts.length;
    if (complete) parked = false;
    return state();
  };
  return {
    step,
    activate() {
      while (!complete) step();
    },
    park() {
      for (const part of parts) part.park();
      placed = 0;
      complete = false;
      parked = true;
    },
    get started() {
      return placed > 0;
    },
    get state() {
      return state();
    },
    get active() {
      return sum('active');
    },
    get parked() {
      return sum('parked');
    },
    owns: (handle) => parts.some((p) => p.owns(handle)),
    dispose() {
      for (const part of parts) part.dispose();
      placed = 0;
      complete = false;
      parked = false;
    },
  };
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
 * Interiors (P10.5, `poi-interiors.ts`): near, its rooms are ambient volumes naming their reverb
 * and its lamps are in the light pool (bulbs and tubes glowing, one mesh; lanterns' flames by
 * their level); while its shell shows, its roofs are shelters. The interior itself is drawn only
 * from inside one of its rooms or through a portal in view within `portalM`
 * (`world.interiors.view`, a few times a second); its meshes cast shadows only from inside, the
 * outside doors' leaves while near.
 * Everything a POI can draw compiles behind the loading screen (a stand-in mesh per material).
 * Debug: `__DS__.buildings.{stats, poi, castDown, visible}`, `__DS__.state().buildings`, an
 * overlay line; `__DS__.doors`, `__DS__.state().doors`; `__DS__.interiors.{stats(), inside(),
 * visible(poi), pin(poi, shown), cast(poi, on), lamps(poi, on)}`, `__DS__.state().interiors`.
 */
export function WorldBuildings(props: WorldBuildingsProps): null {
  const { world, pose, quality, surfaces, uniforms, events, interactables, inventory } = props;
  // Read at a try, so the scene isn't rebuilt when the story's predicate changes.
  const doorBarred = useRef(props.doorBarred);
  doorBarred.current = props.doorBarred;
  const { onReady, deltas } = props;
  const { ambient, shelters, lights, nav, hideSpots, doorsPort } = props;
  const assets = useAssets();
  const scene = useThree((s) => s.scene);
  const scheduler = useScheduler();
  const { world: physics, rapier } = useRapier();
  // The interiors' view test looks from the player's eye: pinned at mount (ARCHITECTURE §18).
  const [camera] = useState(useThree((s) => s.camera));

  useEffect(() => {
    let live = true;
    const started = performance.now();
    const root = new Group();
    root.name = 'buildings';
    scene.add(root);

    const entries: Entry[] = [];
    // The story's lamps (P17): `<poi>/light:<id>` → on, as the world rules last said.
    const storyLamps = new Map<string, boolean>();
    // The memory of 1986 (P17.3): every POI's lamps lit while it lasts.
    let memoryOn = false;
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
        spots: null,
        shell: null,
        interior: null,
        faded: [],
        casters: [],
        casting: false,
        castPin: null,
        leaves: [],
        sunCasters: [],
        sunCasting: true,
        view: null,
        glow: null,
        flames: { interior: null, exterior: null },
        decals: [],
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
      interactables,
      // The key the player carries for a door (P11.10): any item that unlocks it.
      keyFor: (doorId) =>
        doorBarred.current?.(doorId)
          ? null
          : (keysFor(doorId).find((k) => inventory.count(k) > 0) ?? null),
      unlocked: () => deltas.getState().unlocked,
    });
    // Every built POI's items to pick up (P11.3).
    const pickups = createPickups({
      registry: interactables,
      inventory,
      assets,
      events,
      taken: () => deltas.getState().taken,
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

    // Decals (P10.6): every placed prefab's painted into one atlas once the fonts are in (or the
    // wait ran out: fallback families), then one shared material.
    const faces: DecalFace[] = entries.flatMap((e) =>
      e.prefab.decals.map((d, i) => ({ ...d, key: decalKey(e.poi, d.id, i) })),
    );
    let decals: {
      atlas: DecalAtlas;
      material: ReturnType<typeof createDecalMaterial>;
      fonts: DecalFonts;
    } | null = null;
    const heldFonts: AssetId[] = [];
    if (faces.length > 0) {
      const families = new Map<string, string>();
      const fontIds = Object.values(DECAL_FONTS) as AssetId[];
      const fontLoads = Promise.allSettled(
        fontIds.map((id) =>
          assets.acquireFont(id).then((font) => {
            if (!live) {
              assets.release(id);
              return;
            }
            heldFonts.push(id);
            families.set(id, font.family);
          }),
        ),
      );
      const fontWait = new Promise<void>((resolve) => setTimeout(resolve, T.waitMs.textures));
      Promise.race([fontLoads, fontWait]).then(() => {
        if (!live) return;
        for (const id of fontIds) {
          if (!families.has(id))
            buildingsLog.warn(`${id} missing: decals paint in a fallback font`);
        }
        const fonts: DecalFonts = {
          painted: families.get(DECAL_FONTS.painted) ?? 'serif',
          print: families.get(DECAL_FONTS.print) ?? 'sans-serif',
        };
        const atlas = createDecalAtlas(faces, fonts);
        decals = {
          atlas,
          material: createDecalMaterial({ map: atlas.texture, wetness: uniforms.wetness }),
          fonts,
        };
        buildingsLog.info(`decals: ${faces.length} painted into a ${atlas.size} px atlas`);
      });
    }
    const decalsReady = (): boolean => faces.length === 0 || decals !== null;

    // The bulbs' and tubes' glow, one mesh per POI with this material (P10.5).
    const glowMaterial = createGlowMaterial();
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
    const leafMovers: (() => void)[] = [];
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
      const glowGeometry = standInGeometry({ position: 3, color: 3 });
      const decalStandIn = standInGeometry({ position: 3, normal: 3, uv: 2 });
      standIns.push(kitGeometry, propGeometry, glowGeometry, decalStandIn);
      const meshes: Mesh[] = [];
      const add = (
        geometry: BufferGeometry,
        material: Material,
        cast: boolean,
        receive = true,
      ): void => {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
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
      if (entries.some((e) => e.prefab.lights.length > 0))
        add(glowGeometry, glowMaterial, false, false);
      if (decals) add(decalStandIn, decals.material, false);
      precompile = createPrecompileGroup(meshes, { onDone: disposeStandIns });
      scene.add(precompile);
      buildingsLog.info(`warming ${meshes.length} materials`);
    };

    /**
     * Hangs a finished POI's meshes and makes its collider set (created when it goes near), a step
     * at a time like the rest of its job: it took 2 ms of a frame by itself on the largest POI.
     */
    function* finish(
      e: Entry,
      b: Built,
      k: { shell: KitMaterials; interior: KitMaterials },
    ): Generator<void, void, void> {
      const shell = new Group();
      shell.name = `${e.poi}:shell`;
      const interior = new Group();
      interior.name = `${e.poi}:interior`;
      const hang = (group: Group, geometry: BufferGeometry, material: Material, cast: boolean) => {
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.name = `${group.name}:${material.name}`;
        // The interior stays out of the sun's cascades (engine/render/layers.ts).
        if (group === interior) mesh.layers.set(RENDER_LAYERS.interior);
        group.add(mesh);
        e.bytes += geometryBytes(geometry);
        return mesh;
      };
      // Interior casters start dark (cast only from inside: `casters`).
      const caster = (mesh: Mesh): Mesh => {
        mesh.castShadow = false;
        e.casters.push(mesh);
        return mesh;
      };
      for (const slot of KIT_SLOTS) {
        const g = b.build.shell[slot];
        if (g) e.sunCasters.push(hang(shell, g, k.shell.materials[slot], true));
        const i = b.build.interior[slot];
        if (i) e.faded.push(caster(hang(interior, i, k.interior.materials[slot], true)));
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
        // Interior props stay dry and fade with the interior; exterior ones keep fade 1, and cast
        // into the sun's near cascades only.
        mesh.userData.wet = m.layer === 'interior' ? 0 : 1;
        if (m.layer === 'interior') {
          e.faded.push(mesh);
          if (mesh.castShadow) caster(mesh);
        } else {
          mesh.layers.set(RENDER_LAYERS.detail);
          if (mesh.castShadow) e.sunCasters.push(mesh);
        }
        if (m.name === 'flame') e.flames[m.layer] = mesh;
      }
      // Decals: one mesh per layer; interior ones dry and faded with the interior.
      if (decals) {
        for (const layer of ['shell', 'interior'] as const) {
          yield;
          const g = decalGeometry(
            b.build.decals.filter((d) => d.interior === (layer === 'interior')),
            decals.atlas.cells,
            decals.atlas.back,
          );
          if (!g) continue;
          e.decals.push(g);
          const mesh = hang(layer === 'interior' ? interior : shell, g, decals.material, false);
          mesh.userData.wet = layer === 'interior' ? 0 : 1;
          if (layer === 'interior') e.faded.push(mesh);
        }
      }
      yield;
      hideSpots?.addPoi(e.poi, b.build.hideSpots);
      const leaves = doors.addPoi(e.poi, b.build.doors, b.build.rooms, {
        shell: k.shell.materials.wood,
        interior: k.interior.materials.wood,
      });
      for (const m of leaves.shell) {
        m.layers.set(RENDER_LAYERS.plug);
        shell.add(m);
        e.leaves.push(m);
      }
      for (const m of leaves.interior) {
        m.layers.set(RENDER_LAYERS.interior);
        interior.add(caster(m));
        e.faded.push(m);
      }
      // A swinging leaf redraws the shadowed lamps near it (P18.1: still lamps don't).
      for (const m of [...leaves.shell, ...leaves.interior]) {
        const id = m.name.slice('door:'.length);
        const at = m.matrixWorld.elements;
        leafMovers.push(
          lights.addMover({
            position: {
              get x() {
                return at[12] ?? 0;
              },
              get y() {
                return at[13] ?? 0;
              },
              get z() {
                return at[14] ?? 0;
              },
            },
            radiusM: T.leafMoverM,
            moving: () => {
              const state = doors.state(id);
              return state === 'opening' || state === 'closing';
            },
          }),
        );
      }
      shell.visible = false;
      interior.visible = false;
      yield;
      const view = createPoiInterior(e.poi, b.build, e.origin.yawDeg * DEG, {
        ambient,
        shelters,
        lights,
        doorShut: (id) => {
          const state = doors.state(id);
          return state === 'closed' || state === 'locked';
        },
        tuning: T.interiors,
      });
      e.view = view;
      // A Deep Sthaan lit before (this session or a loaded save's) burns from the start (P12.4).
      if (deltas.getState().lit.includes(e.poi)) view.switchLamps(true);
      // The memory of 1986 (P17.3): every lamp lit.
      if (memoryOn) view.switchLamps(true);
      // The story's lamps (P17), as the rules last said.
      for (const [id, on] of storyLamps) {
        if (id.startsWith(`${e.poi}/light:`)) view.setLamp(id, on);
      }
      if (view.glow) {
        const glow = new Mesh(view.glow, glowMaterial);
        glow.name = `${e.poi}:glow`;
        glow.castShadow = false;
        glow.receiveShadow = false;
        glow.visible = false;
        root.add(glow);
        e.glow = glow;
      }
      yield;
      e.colliders = createSteppedColliders(
        { world: physics, rapier, surfaces, boxes: b.boxes, parkDropM: T.parkDropM },
        T.collidersPerStep,
      );
      // Only now does anything else look at it: bounds, tiers, the view test.
      root.add(shell, interior);
      lights.invalidate();
      e.shell = shell;
      e.interior = interior;
      e.built = b;
      const spots = registerSpots(interactables, events, b.build.interactables);
      const boxes = registerContainers(
        interactables,
        inventory,
        events,
        b.build.containers,
        deltas.getState().emptied,
      );
      e.spots = () => {
        spots();
        boxes();
      };
      pickups.addPoi(b.build.items, (spot) =>
        insideRoom(spot.position, b.build.rooms) ? interior : shell,
      );
      setBuiltBounds(e.stream, b.build.bounds);
      const s = e.stats;
      buildingsLog.info(
        `${e.poi}: ${s.pieces} pieces, ${s.triangles + b.props.triangles} triangles ` +
          `(${b.props.triangles} props), ${s.slices} slices, ${s.totalMs.toFixed(1)} ms ` +
          `(slice max ${s.maxSliceMs.toFixed(2)} ms), ${(e.bytes / 1024).toFixed(0)} KiB, ` +
          `${b.boxes.length} colliders`,
      );
      if (b.props.missing > 0) buildingsLog.warn(`${e.poi}: ${b.props.missing} props not drawn`);
    }

    function* poiJob(
      e: Entry,
      k: { shell: KitMaterials; interior: KitMaterials },
    ): Generator<void, void, void> {
      const build = yield* buildPoi(e.prefab, e.origin, KIT, e.stats);
      const merged = yield* mergePoiProps(build.props, models.models, T.props.mergeVerticesPerStep);
      yield;
      const boxes = withPropBounds(build, e.prefab, models.models);
      yield;
      yield* finish(e, { build, props: merged, boxes }, k);
    }

    /**
     * Shows the tier: shell, colliders, the interiors' registrations (the interior itself shows
     * by the view test: `world.interiors.view`). With `busy` (a build's slice ran this frame) a
     * collider part waits for the next frame: one creation in a session costs 1.1–1.9 ms whatever
     * the box (the physics world growing at its ~990th collider, P10.8), and with a slice that
     * passed streaming's 2 ms cap.
     */
    const apply = (e: Entry, busy: boolean): void => {
      if (!e.shell || !e.interior) return;
      const { tier } = e.stream;
      const { shellM } = e.prefab;
      const shown = tier !== 'hidden' && (shellM === undefined || e.stream.distanceM <= shellM);
      // What casts near a shadowed lamp changed: its map redraws (P18.1).
      if (shown !== e.shell.visible) lights.invalidate();
      e.shell.visible = shown;
      e.view?.setTier(tier);
      if (e.glow) e.glow.visible = tier === 'near';
      // Lamps reach no further than the pool's distance and the torch its range: both well inside
      // this on every tier, so only the sun's cascades lose these; a small POI's `castM` takes
      // them out of the lamps' and the torch's maps too (its shadow is a metre long).
      const sun =
        e.stream.distanceM <=
        Math.min(
          quality.getState().settings.shadows.sunDistanceM + T.sunShadowM,
          e.prefab.castM ?? Number.POSITIVE_INFINITY,
        );
      if (sun !== e.sunCasting) {
        e.sunCasting = sun;
        for (const m of e.sunCasters) m.castShadow = sun;
        lights.invalidate();
      }
      // A door's leaf casts nearer still, by its own distance (a big POI's bounds can be near
      // while its far doors aren't): its shadow is short (P18.1).
      const leafM =
        tier === 'near'
          ? Math.min(
              quality.getState().settings.shadows.sunDistanceM + T.leafShadowM,
              e.prefab.castM ?? Number.POSITIVE_INFINITY,
            )
          : -1;
      for (const m of e.leaves) {
        const at = m.matrixWorld.elements;
        const cast = Math.hypot((at[12] ?? 0) - pose.x, (at[14] ?? 0) - pose.z) <= leafM;
        if (cast !== m.castShadow) {
          m.castShadow = cast;
          lights.invalidate();
        }
      }
      const c = e.colliders;
      if (!c) return;
      if (tier === 'near' && c.state !== 'active') {
        if (busy && ready) return;
        const t0 = performance.now();
        // A part a frame in play: a whole POI's took over 2 ms, streaming's cap (P10.8).
        let state = c.step();
        while (!ready && state !== 'active') state = c.step();
        if (state === 'active') {
          doors.activate(e.poi);
          nav?.poiChanged(e.stream.footprint);
        }
        e.activateMs = Math.max(e.activateMs, performance.now() - t0);
      } else if (tier !== 'near' && c.started) {
        c.park();
        doors.park(e.poi);
        nav?.poiChanged(e.stream.footprint);
      }
    };

    let building: Entry | null = null;
    let ready = false;
    const isStarted = (s: StreamedPoi): boolean => (byStream.get(s)?.job ?? null) !== null;
    const spawnReady = (s: StreamedPoi): boolean => {
      const e = byStream.get(s);
      return !!e?.built && (s.tier !== 'near' || e.colliders?.state === 'active');
    };

    /** The interior from the camera: inside or through a portal, faded, casting from inside. */
    const showInterior = (e: Entry): void => {
      const view = e.view;
      if (!view || !e.interior) return;
      view.view(_eye, _frustum);
      const fade = Math.min(e.stream.fade, view.viewFade);
      e.interior.visible = fade > 0;
      if (fade !== e.fade) {
        e.fade = fade;
        for (const m of e.faded) m.userData.fade = fade;
        // The interior's casters dither with it in the lamps' maps too (P18.1).
        lights.invalidate();
      }
      const cast = e.castPin ?? view.inside;
      if (cast !== e.casting) {
        e.casting = cast;
        for (const m of e.casters) m.castShadow = cast;
        lights.invalidate();
      }
    };

    const removers = [
      // The story's lamps (P17, `content/narrative/lamps.ts`): held for POIs built later.
      events.on('lamp:switch', ({ id, on }) => {
        storyLamps.set(id, on);
        const slash = id.indexOf('/light:');
        const poi = id.slice(0, slash);
        entries.find((x) => x.poi === poi)?.view?.setLamp(id, on, T.storyLampS);
      }),
      // The memory of 1986 (P17.3): the town lit as it was that night, then as it is.
      events.on('world:memory', ({ on }) => {
        memoryOn = on;
        for (const e of entries) e.view?.switchLamps(on ? true : null, T.storyLampS);
      }),
      // A pickup taken off a lamp-lit table leaves no shadow behind (P18.1).
      events.on('item:picked', () => lights.invalidate()),
      // A door the story opened (P17: no key): its leaf unlocks now if it's built.
      events.on('door:unlocked', ({ id, itemId }) => {
        if (itemId === null) doors.lock(id, false);
      }),
      // A shrine's diya lit now: its lamp comes up (P12.4).
      events.on('shrine:lit', ({ poi }) =>
        entries.find((x) => x.poi === poi)?.view?.switchLamps(true, T.shrineLightS),
      ),
      registerDoorSystems(scheduler, doors),
      // A tile waits while a near POI's colliders are still coming in.
      nav?.attachBuildings({
        pending: (x0, z0, x1, z1) =>
          entries.some(
            (e) =>
              e.stream.tier === 'near' &&
              e.colliders?.state !== 'active' &&
              footprintOverlaps(e.stream.footprint, x0, z0, x1, z1),
          ),
        doorLinks: () => doors.doorLinks(),
        doors: () => doors.list(),
      }) ?? (() => {}),
      exposeDebug('pickups', { list: () => pickups.list(), picked: () => [...pickups.picked()] }),
      scheduler.register({
        id: 'world.interiors.view',
        phase: 'lateUpdate',
        tickHz: T.interiors.visibilityHz,
        enabled: true,
        update: () => {
          camera.updateMatrixWorld();
          camera.getWorldPosition(_eye);
          _viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          _frustum.setFromProjectionMatrix(
            _viewProjection,
            camera.coordinateSystem,
            camera.reversedDepth,
          );
          for (const e of entries) showInterior(e);
        },
      }),
      scheduler.register({
        id: 'world.interiors.lamps',
        phase: 'lateUpdate',
        // After the light pool (40): this frame's levels.
        order: 45,
        enabled: true,
        update: () => {
          for (const e of entries) {
            const view = e.view;
            if (!view) continue;
            view.updateLamps();
            const { interior, exterior } = view.flame;
            // An unlit lamp's flames aren't drawn (P16.8: a dark flame was a draw, e.g. every
            // unlit Deep Sthaan's diya).
            const fi = e.flames.interior;
            if (interior >= 0 && fi) {
              fi.userData.flame = interior;
              fi.visible = interior > 0;
            }
            const fe = e.flames.exterior;
            if (exterior >= 0 && fe) {
              fe.userData.flame = exterior;
              fe.visible = exterior > 0;
            }
          }
        },
      }),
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
          pickups.cull(pose.x, pose.z, T.pickupDrawM);
          const k = kits;
          if (!k || !modelsReady() || !decalsReady()) return;
          if (!precompile) warm(k);
          if (!building) {
            const next = nextToBuild(streams, isStarted, viewM, T);
            const e = next ? byStream.get(next) : undefined;
            if (e) {
              e.job = poiJob(e, k);
              building = e;
            }
          }
          const e = building;
          const busy = !!e?.job;
          if (e?.job) {
            const t0 = performance.now();
            const budget = ready ? T.budgetMs.play : T.budgetMs.loading;
            const r = runSliced(e.job, budget, undefined, e.stats);
            if (r.done) building = null;
            if (ready) e.playSliceMaxMs = Math.max(e.playSliceMaxMs, performance.now() - t0);
          }
          for (const e of entries) apply(e, busy);
          if (!ready && pickups.loading() === 0 && everyWithin(streams, viewM, spawnReady)) {
            ready = true;
            // The pickups' materials (they hang in interiors, hidden now): the geometries are
            // the pickups' own, so nothing to dispose.
            const items = pickups.warmMeshes();
            if (items.length > 0) scene.add(createPrecompileGroup(items));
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
        maxStepAt: e.stats.maxStepAt,
        steps: e.stats.steps,
        pieces: e.stats.pieces,
        playSliceMaxMs: e.playSliceMaxMs,
        totalMs: e.stats.totalMs,
        triangles: e.stats.triangles + (e.built?.props.triangles ?? 0),
        draws:
          (e.shell?.visible ? e.shell.children.length : 0) +
          (e.interior?.visible ? e.interior.children.length : 0) +
          (e.glow?.visible ? 1 : 0),
        colliders: { active: e.colliders?.active ?? 0, parked: e.colliders?.parked ?? 0 },
        activateMs: e.activateMs,
        distanceM: e.stream.distanceM,
        fade: e.stream.fade,
        /** Whether its shell casts now (out of the sun's reach it doesn't). */
        sunCasting: e.sunCasting,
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
        /** The decal atlas (P10.6): its size, the families it painted with, decals per POI. */
        decals: () => ({
          ready: decals !== null,
          faces: faces.length,
          atlasPx: decals?.atlas.size ?? 0,
          cells: decals?.atlas.cells.size ?? 0,
          fonts: decals?.fonts ?? null,
          pois: entries.map((e) => ({
            poi: e.poi,
            shell: e.built?.build.decals.filter((d) => !d.interior).length ?? 0,
            interior: e.built?.build.decals.filter((d) => d.interior).length ?? 0,
            meshes: e.decals.length,
          })),
        }),
        /** The flames' glow (× their lamp's level, P10.5). */
        flame: (v: number) => {
          flame.value = v;
        },
      }),
      exposeDebug('interiors', {
        /** Per built POI: rooms, portals, registered volumes, shelters, lamps, the view test. */
        stats: () =>
          entries.flatMap((e) =>
            e.view ? [{ ...e.view.stats(), interiorMeshes: e.interior?.children.length ?? 0 }] : [],
          ),
        /** The room the camera is in (its POI and EntityId), or null. */
        inside: () => {
          const e = entries.find((x) => x.view?.inside);
          return e?.view ? { poi: e.poi, room: e.view.room } : null;
        },
        /** Whether a POI's interior is drawn now. */
        visible: (poi: string) => entries.find((x) => x.poi === poi)?.interior?.visible ?? false,
        /** Holds a POI's view test (true shown, false hidden, null follow it). */
        pin: (poi: string, shown: boolean | null) => {
          entries.find((x) => x.poi === poi)?.view?.pin(shown);
        },
        /** Holds whether a POI's interior casts shadows (null: from inside only); measuring. */
        cast: (poi: string, on: boolean | null) => {
          const e = entries.find((x) => x.poi === poi);
          if (e) e.castPin = on;
        },
        /** Switches a POI's lamps on or off (null: as its prefab says). */
        lamps: (poi: string, on: boolean | null, fadeS = 0) => {
          entries.find((x) => x.poi === poi)?.view?.switchLamps(on, fadeS);
        },
      }),
      exposeDebugState('interiors', () => {
        let rooms = 0;
        let lamps = 0;
        let lit = 0;
        let visible = 0;
        let room: string | null = null;
        for (const e of entries) {
          const s = e.view?.stats();
          if (!s) continue;
          rooms += s.rooms;
          lamps += s.lights;
          lit += s.lit;
          if (e.interior?.visible) visible++;
          if (s.room) room = s.room;
        }
        camera.getWorldPosition(_eye);
        ambient.at(_eye.x, _eye.y, _eye.z, _scale);
        return {
          rooms,
          volumes: ambient.count,
          shelters: shelters.count,
          lights: lamps,
          lit,
          visible,
          room,
          ambient: _scale.ambient,
          environment: _scale.environment,
          space: ambient.innermost(_eye.x, _eye.y, _eye.z)?.reverb ?? null,
        };
      }),
      registerOverlayLine('buildings', () => {
        const near = entries.find((e) => e.stream.tier === 'near');
        const built = entries.filter((e) => e.built).length;
        return near
          ? `buildings ${built} built · ${near.poi} ${near.stream.distanceM.toFixed(0)} m, fade ${near.stream.fade.toFixed(2)}, colliders ${near.colliders?.active ?? 0}`
          : `buildings ${built} built${building ? ` · building ${building.poi}` : ''}`;
      }),
    );

    if (doorsPort) doorsPort.current = doors;
    return () => {
      live = false;
      for (const remove of removers) remove();
      root.removeFromParent();
      if (doorsPort?.current === doors) doorsPort.current = null;
      for (const e of entries) hideSpots?.removePoi(e.poi);
      for (const remove of leafMovers) remove();
      doors.dispose();
      pickups.dispose();
      for (const e of entries) {
        e.spots?.();
        e.view?.dispose();
        e.colliders?.dispose();
        if (e.built) {
          disposePoiBuild(e.built.build);
          disposeMergedProps(e.built.props);
        }
        for (const g of e.decals) g.dispose();
      }
      // An unfinished job holds no GPU resources yet; let it go.
      precompile?.removeFromParent();
      disposeStandIns();
      kits?.shell.dispose();
      kits?.interior.dispose();
      glowMaterial.dispose();
      decals?.material.dispose();
      decals?.atlas.dispose();
      for (const id of heldFonts) assets.release(id);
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
    interactables,
    inventory,
    deltas,
    ambient,
    shelters,
    lights,
    nav,
    hideSpots,
    doorsPort,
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
