import type { ItemId } from '@content/schemas/item.schema';
import type { DoorTuning } from '@content/tuning/doors';
import { DOOR_TUNING } from '@content/tuning/doors';
import { INTERACTION_TUNING } from '@content/tuning/interaction';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { COLLISION, queryGroups } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive } from '@engine/physics/rapier';
import { doorLeafGeometry } from '@game/buildings/kit';
import { batchKit } from '@game/buildings/kit-batch';
import type { V3 } from '@game/buildings/kit-types';
import type { PrefabDoor, PrefabRoom } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import type { BufferGeometry, Material } from 'three/webgpu';
import { Matrix4, Mesh, Quaternion, Vector3 } from 'three/webgpu';
import type {
  DoorEvent,
  DoorMotion,
  DoorSide,
  DoorSim,
  DoorState,
  LeafPivots,
  LeafPose,
} from './doors';
import {
  awaySide,
  createDoorSim,
  doorMotion,
  geometryBounds,
  inwardSide,
  leafAngle,
  leafPoint,
  leafPose,
  lockDoor,
  mirrorLeafZ,
  operateDoor,
  slamDoor,
  stepDoor,
} from './doors';
import type { SurfaceMap } from './surface-map';

type RigidBody = ReturnType<PhysicsWorld['createRigidBody']>;
type Cuboid = InstanceType<RapierModule['Cuboid']>;

/** A door's leaf blocks like a wall: the KCC, use rays and audio occlusion rays all see it. */
const LEAF_GROUPS = COLLISION.worldStatic;
/** A swing holds for these (the player now, creatures from P13). */
const BLOCKERS = queryGroups(['PLAYER', 'CREATURE']);
/** A navmesh link (P13) counts as open once the leaf is this share of the way open. */
const LINK_OPEN_SHARE = 0.6;
/** Leaf meshes are rewritten only when the drawn angle moved more than this, rad. */
const DRAW_EPSILON_RAD = 1e-5;
/** Kept in `log` (debug, E2E): the latest door events. */
const LOG_LENGTH = 32;
const EVENT_TYPE = {
  opened: 'door:opened',
  closed: 'door:closed',
  slammed: 'door:slammed',
  locked: 'door:locked',
} as const satisfies Record<DoorEvent, string>;

/** A door for P13's navmesh links: where it is (the doorway's middle, on the floor), passable? */
export type DoorLink = {
  readonly id: string;
  readonly position: V3;
  readonly open: boolean;
  readonly locked: boolean;
};

/** One door as debug and E2E see it. */
export type DoorInfo = {
  readonly id: string;
  readonly poi: string;
  readonly state: DoorState;
  readonly angleDeg: number;
  readonly side: DoorSide;
  readonly blocked: boolean;
  readonly body: 'none' | 'active' | 'parked';
  readonly interior: boolean;
  readonly hinge: V3;
  readonly yawDeg: number;
  readonly width: number;
  readonly height: number;
  readonly outward: V3;
  /** The doorway's middle on the floor (world). */
  readonly center: V3;
};

type Door = {
  readonly def: PrefabDoor;
  readonly poi: string;
  readonly sim: DoorSim;
  readonly pivots: LeafPivots;
  /** The leaf's box in its frame: centre and half extents. */
  readonly center: V3;
  readonly half: V3;
  readonly interior: boolean;
  readonly mesh: Mesh;
  /** Where its sounds and events come from: the hinge (opening), the latch edge (the rest). */
  readonly hingeSound: V3;
  readonly latchSound: V3;
  readonly link: { id: string; position: V3; open: boolean; locked: boolean };
  body: RigidBody | null;
  collider: Collider | null;
  probe: Cuboid | null;
  parked: boolean;
  /** Takes it out of the interaction registry. */
  unregister: (() => void) | null;
  /** Drawn angles at the last two fixed steps (drawing interpolates), and the mesh's now. */
  prevAngle: number;
  angle: number;
  meshAngle: number;
};

export type DoorStats = {
  readonly doors: number;
  readonly bodies: number;
  readonly parked: number;
  readonly moving: number;
  readonly blocked: number;
  readonly events: Readonly<Record<DoorEvent, number>>;
  /** Times the player used one (through the interaction system). */
  readonly uses: number;
};

/**
 * Every door of the built POIs (P10.4, ARCHITECTURE §10.4), keyed by EntityId: its state machine
 * (`doors.ts`), a plank leaf mesh (one per door, the geometry shared per size, the kit's wood
 * material: the shell's outside, the dry, faded interior set's for partition doors) and, from the
 * POI's first time near, a kinematic body with a box collider on the static world's groups (it
 * blocks the KCC, use rays and occlusion rays). `step` (fixed phase, before the controller) moves
 * swinging leaves, each step first testing the leaf's next pose (grown toward its motion) against
 * the player and creatures: a step that would touch one is not taken (the door holds). Bodies are
 * parked below the world with their POI's colliders and put back, never removed in play.
 * Announces `door:opened` (at the hinge, as it starts), `door:closed` / `door:slammed` (at the
 * latch, as the leaf meets the frame), `door:locked` (a try on a locked door), each with a
 * `noise:emitted` (`DoorTuning.noiseM`). Each door is an `open` interactable (P11.1): its point at
 * the doorway's middle, its leaf's collider bound to it (the centre ray), its leaf the focus hint,
 * focusable while its body is in play. State lives here so P12's world deltas can read it.
 */
export type DoorRegistry = {
  /** A built POI's doors: leaf meshes to hang (shell, interior); bodies come with `activate`. */
  addPoi(
    poi: string,
    doors: readonly PrefabDoor[],
    rooms: readonly PrefabRoom[],
    materials: { readonly shell: Material; readonly interior: Material },
  ): { readonly shell: readonly Mesh[]; readonly interior: readonly Mesh[] };
  /** The POI's doors get their bodies (the first time) or have them put back. */
  activate(poi: string): void;
  /** The POI's door bodies go below the world (with its colliders). */
  park(poi: string): void;
  /** Someone at `from` (default: the user, i.e. the player) uses the door; null if unknown. */
  use(id: string, from?: { readonly x: number; readonly z: number }): DoorEvent | null;
  slam(id: string): boolean;
  lock(id: string, locked: boolean): void;
  state(id: string): DoorState | null;
  /** The door a collider belongs to (a use ray's hit). */
  byCollider(handle: number): string | null;
  /** Read-only links for P13's navmesh (the same objects, updated on each call). */
  doorLinks(): readonly DoorLink[];
  list(): DoorInfo[];
  /** Fixed step: swings, blocking tests, kinematic targets, events. */
  step(dtS: number): void;
  /** Draws the leaves between the last two fixed steps (`ctx.alpha`). */
  draw(alpha: number): void;
  stats(): DoorStats;
  /** The latest events, `door:opened <id>` etc., oldest first. */
  readonly log: readonly string[];
  dispose(): void;
};

const _q = new Quaternion();
const _v = new Vector3();
const _one = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
const IDENTITY = new Matrix4();

/** True when a point stands inside one of the rooms (a door's hinge: a partition's door). */
export function insideRoom(hinge: V3, rooms: readonly PrefabRoom[]): boolean {
  const [x, y, z] = hinge;
  return rooms.some(
    (r) =>
      x > r.min[0] &&
      x < r.max[0] &&
      z > r.min[2] &&
      z < r.max[2] &&
      y >= r.min[1] - 0.1 &&
      y < r.max[1],
  );
}

/** A point in a door's frame (translate(hinge) × rotateY(yaw)) in world space. */
function doorPoint(def: PrefabDoor, x: number, y: number, z: number): V3 {
  const c = Math.cos(def.yawRad);
  const s = Math.sin(def.yawRad);
  return [def.hinge[0] + x * c + z * s, def.hinge[1] + y, def.hinge[2] - x * s + z * c];
}

export function createDoorRegistry(deps: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  readonly events: GameEventBus;
  /** Who `use` without `from` is (the player's feet: `PlayerPose`). */
  readonly user: { readonly x: number; readonly z: number };
  /** Parked bodies wait this far below their place (`BUILDINGS_TUNING.parkDropM`). */
  readonly parkDropM: number;
  /** The interaction system's registry (P11.1); without it the doors are used only by id. */
  readonly interactables?: InteractableRegistry;
  /** The key the player carries for a door, or null (P11.10). */
  readonly keyFor?: (doorId: string) => ItemId | null;
  /** Doors the player unlocked before (the world deltas): they start unlocked. */
  readonly unlocked?: () => readonly string[];
  readonly tuning?: DoorTuning;
}): DoorRegistry {
  const { world, rapier, surfaces, events, user, parkDropM, interactables } = deps;
  const tuning = deps.tuning ?? DOOR_TUNING;
  const motion: DoorMotion = doorMotion(tuning);
  const doors: Door[] = [];
  const byId = new Map<string, Door>();
  const byPoi = new Map<string, Door[]>();
  const byHandle = new Map<number, Door>();
  const links: DoorLink[] = [];
  const geometries = new Map<
    string,
    { geometry: BufferGeometry; bounds: ReturnType<typeof geometryBounds> }
  >();
  const counts: Record<DoorEvent, number> = { opened: 0, closed: 0, slammed: 0, locked: 0 };
  let uses = 0;
  const log: string[] = [];
  const pose: LeafPose = { x: 0, y: 0, z: 0, yawRad: 0 };
  const point = { x: 0, y: 0, z: 0 };
  const rot = { x: 0, y: 0, z: 0, w: 1 };
  const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;

  /** The leaf of a size, mirrored for a left hinge, dry indoors: one geometry each. */
  const leafGeometry = (width: number, height: number, mirrored: boolean, indoor: boolean) => {
    const key = `${width.toFixed(3)}x${height.toFixed(3)}${mirrored ? 'm' : ''}${indoor ? 'i' : ''}`;
    let entry = geometries.get(key);
    if (!entry) {
      let leaf = doorLeafGeometry(width, height);
      if (mirrored) leaf = mirrorLeafZ(leaf);
      // Indoors nothing gets wet or mossy (exposure 0, as the builder does for interior pieces).
      if (indoor) leaf = { ...leaf, exposure: new Float32Array(leaf.exposure.length) };
      const geometry = batchKit([
        { piece: { parts: { wood: leaf }, colliders: [], openings: [] }, matrix: IDENTITY },
      ]).wood;
      if (!geometry) throw new Error('[doors] the leaf batched no geometry');
      entry = { geometry, bounds: geometryBounds(leaf) };
      geometries.set(key, entry);
    }
    return entry;
  };

  /** The leaf's frame at `angle` (into `pose`). */
  const poseAt = (d: Door, angle: number): LeafPose => {
    const [hx, hy, hz] = d.def.hinge;
    return leafPose(hx, hy, hz, d.def.yawRad, d.sim.side, angle, d.pivots, pose);
  };

  const writeMesh = (d: Door, angle: number): void => {
    poseAt(d, angle);
    _q.setFromAxisAngle(_up, pose.yawRad);
    d.mesh.matrix.compose(_v.set(pose.x, pose.y, pose.z), _q, _one);
    d.mesh.matrixWorldNeedsUpdate = true;
    d.meshAngle = angle;
  };

  /** Sets the body's pose at `angle` (teleporting it when `snap`, else its next kinematic one). */
  const writeBody = (d: Door, angle: number, snap: boolean): void => {
    const body = d.body;
    if (!body) return;
    poseAt(d, angle);
    point.x = pose.x;
    point.y = pose.y - (d.parked ? parkDropM : 0);
    point.z = pose.z;
    rot.y = Math.sin(pose.yawRad / 2);
    rot.w = Math.cos(pose.yawRad / 2);
    if (snap) {
      body.setTranslation(point, true);
      body.setRotation(rot, true);
    }
    body.setNextKinematicTranslation(point);
    body.setNextKinematicRotation(rot);
  };

  // The door being stepped, for the blocking test (one closure for all doors).
  let stepping: Door | null = null;
  const blocked = (angle: number): boolean => {
    const d = stepping;
    if (!d?.probe || d.parked) return false;
    // The face the leaf moves toward leads: opening (or rattling), the swing's side; closing,
    // the other.
    const opening = d.sim.swing === 'none' || d.sim.toRad >= d.sim.fromRad;
    const lead = (opening ? 1 : -1) * d.sim.side;
    poseAt(d, angle);
    leafPoint(
      pose,
      d.center[0],
      d.center[1],
      d.center[2] + (lead * tuning.blockMarginM) / 2,
      point,
    );
    rot.y = Math.sin(pose.yawRad / 2);
    rot.w = Math.cos(pose.yawRad / 2);
    return world.intersectionWithShape(point, rot, d.probe, flags, BLOCKERS) !== null;
  };

  const announce = (d: Door, e: DoorEvent): void => {
    const at = e === 'opened' ? d.hingeSound : d.latchSound;
    const pos = { x: at[0], y: at[1], z: at[2] };
    const type = EVENT_TYPE[e];
    counts[e] += 1;
    log.push(`${type} ${d.def.id}`);
    if (log.length > LOG_LENGTH) log.shift();
    if (type === 'door:opened') {
      events.emit(type, { id: d.def.id, pos, creak: d.def.creak ?? tuning.creakChance });
    } else {
      events.emit(type, { id: d.def.id, pos });
    }
    const radius =
      e === 'opened'
        ? tuning.noiseM.open
        : e === 'closed'
          ? tuning.noiseM.close
          : e === 'slammed'
            ? tuning.noiseM.slam
            : tuning.noiseM.locked;
    if (radius > 0) events.emit('noise:emitted', { pos: { ...pos }, radius, source: 'object' });
  };

  const createBody = (d: Door): void => {
    poseAt(d, leafAngle(d.sim, motion));
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.x, pose.y, pose.z)
        .setRotation({ x: 0, y: Math.sin(pose.yawRad / 2), z: 0, w: Math.cos(pose.yawRad / 2) }),
    );
    const [cx, cy, cz] = d.center;
    const [hx, hy, hz] = d.half;
    const collider = world.createCollider(
      rapier.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(cx, cy, cz)
        .setCollisionGroups(LEAF_GROUPS),
      body,
    );
    surfaces.set(collider.handle, 'wood');
    byHandle.set(collider.handle, d);
    interactables?.bindCollider(collider.handle, d.def.id);
    d.body = body;
    d.collider = collider;
    d.probe = new rapier.Cuboid(hx, hy, hz + tuning.blockMarginM / 2);
  };

  const use = (id: string, from: { readonly x: number; readonly z: number } = user) => {
    const d = byId.get(id);
    if (!d) return null;
    const [hx, , hz] = d.def.hinge;
    const e = operateDoor(d.sim, awaySide(hx, hz, d.def.yawRad, from.x, from.z), motion);
    if (e) announce(d, e);
    return e;
  };

  /**
   * The door as the interaction system sees it: open (or close), from the eye. Locked (P11.10):
   * Unlock while its key is carried (unlocked for good, `door:unlocked`, then opened), else a try
   * rattles it (`door:locked`) and the prompt says Locked for a moment.
   */
  const register = (d: Door, registry: InteractableRegistry): (() => void) => {
    const [x, y, z] = d.link.position;
    let triedAtMs = Number.NEGATIVE_INFINITY;
    return registry.add({
      id: d.def.id,
      kind: 'open',
      point: { x, y: y + tuning.focusHeightM, z },
      verb: () => {
        const state = d.sim.state;
        if (state === 'open' || state === 'opening') return 'close';
        if (state !== 'locked') return 'open';
        if (deps.keyFor?.(d.def.id)) return 'unlock';
        const note = performance.now() - triedAtMs < INTERACTION_TUNING.lockedNoteS * 1000;
        return note ? 'locked' : 'open';
      },
      holdS: () => 0,
      available: () => d.body !== null && !d.parked,
      hint: d.mesh,
      interact: (eye) => {
        uses += 1;
        if (d.sim.state === 'locked') {
          const key = deps.keyFor?.(d.def.id) ?? null;
          if (key) {
            lockDoor(d.sim, false);
            const [lx, ly, lz] = d.latchSound;
            events.emit('door:unlocked', {
              id: d.def.id,
              pos: { x: lx, y: ly, z: lz },
              itemId: key,
            });
          } else {
            triedAtMs = performance.now();
          }
        }
        use(d.def.id, eye);
      },
    });
  };

  return {
    addPoi(poi, defs, rooms, materials) {
      const shell: Mesh[] = [];
      const interior: Mesh[] = [];
      const list = byPoi.get(poi) ?? [];
      byPoi.set(poi, list);
      for (const def of defs) {
        if (byId.has(def.id)) throw new Error(`[doors] duplicate door ${def.id}`);
        const indoor = insideRoom(def.hinge, rooms);
        const { geometry, bounds } = leafGeometry(
          def.width,
          def.height,
          def.side === 'left',
          indoor,
        );
        const { min, max } = bounds;
        const openSide = inwardSide(def.yawRad, def.outward[0], def.outward[2]);
        const mesh = new Mesh(geometry, indoor ? materials.interior : materials.shell);
        mesh.name = `door:${def.id}`;
        mesh.matrixAutoUpdate = false;
        // Off until WorldBuildings says (P10.5: 17 of the leaves' 21 draws at a POI were shadow
        // passes): outside doors cast while their POI is near, partition doors from inside only.
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.fade = 1;
        const h = tuning.soundHeightM;
        const center = doorPoint(def, def.width / 2, 0, 0);
        const d: Door = {
          def,
          poi,
          sim: createDoorSim(def.state, openSide, motion),
          pivots: { plus: Math.max(0, max[2]), minus: Math.max(0, -min[2]) },
          center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
          half: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2],
          interior: indoor,
          mesh,
          hingeSound: doorPoint(def, 0, h, 0),
          latchSound: doorPoint(def, def.width, h, 0),
          link: { id: def.id, position: center, open: false, locked: false },
          body: null,
          collider: null,
          probe: null,
          parked: false,
          unregister: null,
          prevAngle: 0,
          angle: 0,
          meshAngle: Number.NaN,
        };
        // Unlocked by the player before (the world deltas).
        if (d.sim.state === 'locked' && deps.unlocked?.().includes(def.id)) lockDoor(d.sim, false);
        d.angle = d.prevAngle = leafAngle(d.sim, motion);
        writeMesh(d, d.angle);
        doors.push(d);
        list.push(d);
        byId.set(def.id, d);
        links.push(d.link);
        if (interactables) d.unregister = register(d, interactables);
        (indoor ? interior : shell).push(mesh);
      }
      return { shell, interior };
    },
    activate(poi) {
      for (const d of byPoi.get(poi) ?? []) {
        if (!d.body) {
          createBody(d);
        } else if (d.parked) {
          d.parked = false;
          writeBody(d, d.angle, true);
        }
      }
    },
    park(poi) {
      for (const d of byPoi.get(poi) ?? []) {
        if (!d.body || d.parked) continue;
        d.parked = true;
        writeBody(d, d.angle, true);
      }
    },
    use,
    slam(id) {
      const d = byId.get(id);
      return d ? slamDoor(d.sim, motion) : false;
    },
    lock(id, locked) {
      const d = byId.get(id);
      if (d) lockDoor(d.sim, locked);
    },
    state: (id) => byId.get(id)?.sim.state ?? null,
    byCollider: (handle) => byHandle.get(handle)?.def.id ?? null,
    doorLinks() {
      for (const d of doors) {
        d.link.open = d.sim.angle >= motion.openRad * LINK_OPEN_SHARE;
        d.link.locked = d.sim.state === 'locked';
      }
      return links;
    },
    list: () =>
      doors.map((d) => ({
        id: d.def.id,
        poi: d.poi,
        state: d.sim.state,
        angleDeg: (leafAngle(d.sim, motion) * 180) / Math.PI,
        side: d.sim.side,
        blocked: d.sim.blocked,
        body: d.body ? (d.parked ? 'parked' : 'active') : 'none',
        interior: d.interior,
        hinge: d.def.hinge,
        yawDeg: (d.def.yawRad * 180) / Math.PI,
        width: d.def.width,
        height: d.def.height,
        outward: d.def.outward,
        center: d.link.position,
      })),
    step(dtS) {
      for (const d of doors) {
        const { sim } = d;
        d.prevAngle = d.angle;
        if (sim.swing === 'none' && sim.rattleS < 0) continue;
        stepping = d;
        const e = stepDoor(sim, dtS, motion, blocked);
        stepping = null;
        d.angle = leafAngle(sim, motion);
        if (d.angle !== d.prevAngle && !d.parked) writeBody(d, d.angle, false);
        if (e) announce(d, e);
      }
    },
    draw(alpha) {
      for (const d of doors) {
        const angle = d.prevAngle + (d.angle - d.prevAngle) * alpha;
        if (Math.abs(angle - d.meshAngle) > DRAW_EPSILON_RAD) writeMesh(d, angle);
      }
    },
    stats() {
      let bodies = 0;
      let parked = 0;
      let moving = 0;
      let held = 0;
      for (const d of doors) {
        if (d.body) bodies += 1;
        if (d.parked) parked += 1;
        if (d.sim.swing !== 'none') moving += 1;
        if (d.sim.blocked) held += 1;
      }
      return {
        doors: doors.length,
        bodies,
        parked,
        moving,
        blocked: held,
        events: { ...counts },
        uses,
      };
    },
    log,
    dispose() {
      for (const d of doors) {
        d.unregister?.();
        d.unregister = null;
        const body = d.body;
        if (!body) continue;
        if (d.collider) surfaces.delete(d.collider.handle);
        // Same guard as removeColliders: the world may already be freed and replaced.
        if (isLive(body) && world.getRigidBody(body.handle) === body) world.removeRigidBody(body);
        d.body = null;
        d.collider = null;
      }
      byHandle.clear();
      for (const g of geometries.values()) g.geometry.dispose();
      geometries.clear();
    },
  };
}

/**
 * The doors' systems (P10.4): `world.doors` (fixed, order −20: before the player's controller and
 * the physics step, which applies the kinematic targets) and `world.doors.draw` (update: the
 * leaves between the last two steps). The player uses doors through the interaction system
 * (P11.1). Returns the remover. Debug: `__DS__.doors.{list(), state(id), use(id), slam(id),
 * lock(id, on), links()}`, `__DS__.state().doors`.
 */
export function registerDoorSystems(scheduler: Scheduler, registry: DoorRegistry): () => void {
  const removers = [
    scheduler.register({
      id: 'world.doors',
      phase: 'fixed',
      order: -20,
      enabled: true,
      update: (_ctx, dtS) => registry.step(dtS),
    }),
    scheduler.register({
      id: 'world.doors.draw',
      phase: 'update',
      order: 5,
      enabled: true,
      update: (ctx) => registry.draw(ctx.alpha),
    }),
    exposeDebug('doors', {
      list: () => registry.list(),
      state: (id: string) => registry.state(id),
      use: (id: string) => registry.use(id),
      slam: (id: string) => registry.slam(id),
      lock: (id: string, on: boolean) => registry.lock(id, on),
      links: () => registry.doorLinks().map((l) => ({ ...l })),
    }),
    exposeDebugState('doors', () => ({
      ...registry.stats(),
      log: [...registry.log],
    })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
