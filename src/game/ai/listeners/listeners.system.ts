import type { WorldLayout } from '@content/schemas/world.schema';
import type { ListenersTuning } from '@content/tuning/listeners';
import type { System } from '@engine/core/scheduler';
import { queryGroups } from '@engine/physics/groups';
import type { PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import type { Terrain } from '@engine/procgen';
import { createTerrainFeatures } from '@engine/procgen';
import type { LightManager } from '@engine/render/light-manager';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import type { Camera } from 'three/webgpu';
import { Box3, Frustum, Matrix4, Vector3 } from 'three/webgpu';
import type { CrowdCursors, WardQuery } from './behaviour';
import { createCursors, markView, moveCrowd, resetObservation, testSight } from './behaviour';
import type { Crowd } from './crowd';
import type { Shunt, ShuntSpot } from './grab';
import { chooseShunt } from './grab';
import { groundAt, POSE_LIE, POSE_SIT } from './placement';

/**
 * The Listeners' broadcast system (P14.6, GDD §8.4, §7.7): `listeners.move` (update, after the
 * camera rig) runs the crowd's three passes (`behaviour.ts`) while they're awake: the view
 * frustum, sight rays against the static world under `raysPerFrame`, the unobserved step under
 * `sliceMs`; one that reaches the player grabs (a cooldown apart): `listener:grabbed` (the heart
 * maxes), `scare:triggered` (`scare:listener-grab`, a hit), then the shunt (`grab.ts`) through
 * `place`. Asleep, it costs nothing.
 */

const STATIC = queryGroups(['WORLD_STATIC']);
const DEG = Math.PI / 180;
/** Rays stop this short of their target (its feet may be on a collider's face). */
const RAY_SHORT_M = 0.05;
/** The grab's overhead probe starts this far over a spot's ground. */
const PROBE_RISE_M = 40;
/** Lamp light is read this far over a spot's ground (the chest, as the fear system does). */
const CHEST_M = 1.2;

export type ListenersSystemDeps = {
  readonly crowd: Crowd;
  readonly tuning: ListenersTuning;
  readonly camera: Camera;
  readonly pose: PlayerPose;
  readonly wards: WardQuery;
  readonly events: GameEventBus;
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly lights: LightManager;
  readonly layout: WorldLayout;
  readonly terrain: Terrain;
  /** Wall-clock ms (the movement's time slice). */
  readonly clock: () => number;
};

export type ListenersStats = {
  active: boolean;
  /** Awake ones in range and in the view frustum. */
  inView: number;
  /** Of those, seen (the last ray found a clear line), or not yet tested. */
  observed: number;
  moving: number;
  raysLastFrame: number;
  grabs: number;
  lastShunt: Shunt | null;
};

export type ListenersSystem = {
  readonly system: System;
  readonly active: boolean;
  setActive(on: boolean): void;
  stats(): ListenersStats;
};

export function createListenersSystem(deps: ListenersSystemDeps): ListenersSystem {
  const { crowd, tuning: t, camera, pose, wards, events, world, rapier, lights } = deps;
  const { layout, terrain } = deps;
  const cursors: CrowdCursors = createCursors();
  const frustum = new Frustum();
  const proj = new Matrix4();
  const box = new Box3();
  /** The eye (the camera's world position this frame). */
  const eye = new Vector3();
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const features = createTerrainFeatures(terrain.spec);
  const height = (x: number, z: number): number => terrain.height(x, z);
  const ground = (x: number, z: number): number => groundAt(crowd.floors, height, x, z);
  const target = { x: 0, y: 0, z: 0 };
  let active = false;
  let nowS = 0;
  let grabReadyS = 0;
  const stats: ListenersStats = {
    active: false,
    inView: 0,
    observed: 0,
    moving: 0,
    raysLastFrame: 0,
    grabs: 0,
    lastShunt: null,
  };

  /** Is any of shade `i`'s body (its pose's box, with the margin) in the view frustum? */
  const inFrustum = (i: number): boolean => {
    const s = crowd.scale[i] ?? 1;
    const pose = crowd.pose[i];
    const b =
      pose === POSE_LIE
        ? t.observe.box.lie
        : pose === POSE_SIT
          ? t.observe.box.sit
          : t.observe.box.stand;
    let x = crowd.x[i] ?? 0;
    let z = crowd.z[i] ?? 0;
    if (pose === POSE_LIE) {
      // Lying, the body runs from the root along its facing.
      const half = (t.body.heightM / 2) * s;
      x += Math.sin(crowd.face[i] ?? 0) * half;
      z += Math.cos(crowd.face[i] ?? 0) * half;
    }
    const y = crowd.y[i] ?? 0;
    const r = b.halfM * s + t.observe.marginM;
    box.min.set(x - r, y - t.observe.marginM, z - r);
    box.max.set(x + r, y + b.heightM * s + t.observe.marginM, z + r);
    return frustum.intersectsBox(box);
  };

  /** Is the line from the eye to (x, y, z) blocked by the static world? */
  const lineBlocked = (x: number, y: number, z: number): boolean => {
    const ox = eye.x;
    const oy = eye.y;
    const oz = eye.z;
    const dx = x - ox;
    const dy = y - oy;
    const dz = z - oz;
    const length = Math.hypot(dx, dy, dz);
    if (length <= RAY_SHORT_M * 2) return false;
    ray.origin.x = ox;
    ray.origin.y = oy;
    ray.origin.z = oz;
    ray.dir.x = dx / length;
    ray.dir.y = dy / length;
    ray.dir.z = dz / length;
    return world.castRay(ray, length - RAY_SHORT_M, true, undefined, STATIC) !== null;
  };
  const sightBlocked = (i: number, heightM: number): boolean =>
    lineBlocked(crowd.x[i] ?? 0, (crowd.y[i] ?? 0) + heightM, crowd.z[i] ?? 0);

  /** The grab's spot test: inside the world, out of the rivers, nothing over it, its light. */
  const probe = (x: number, z: number, out: ShuntSpot): ShuntSpot => {
    const g = t.grab;
    const limit = layout.halfExtentM - g.edgeInsetM;
    out.ok = false;
    out.y = 0;
    out.light = 1;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return out;
    terrain.features(x, z, features);
    for (let k = 0; k < terrain.channels.length; k++) {
      const ch = terrain.channels[k];
      const d = features.channelDistanceM[k] ?? Number.POSITIVE_INFINITY;
      if (ch && d < ch.widthM / 2 + g.riverMarginM) return out;
    }
    const y = ground(x, z);
    out.y = y;
    // Down from high over it: the first thing hit must be the ground (not a roof, a wall, a trunk).
    ray.origin.x = x;
    ray.origin.y = y + PROBE_RISE_M;
    ray.origin.z = z;
    ray.dir.x = 0;
    ray.dir.y = -1;
    ray.dir.z = 0;
    const hit = world.castRay(ray, PROBE_RISE_M, true, undefined, STATIC);
    if (hit && y + PROBE_RISE_M - hit.timeOfImpact > y + g.clearM) return out;
    out.light = lights.lightAt(x, y + CHEST_M, z);
    out.ok = true;
    return out;
  };

  const grab = (i: number): void => {
    const from = { x: pose.x, y: pose.y, z: pose.z };
    const to = chooseShunt(pose.x, pose.y, pose.z, pose.yawRad, t.grab, probe);
    grabReadyS = nowS + t.grab.cooldownS;
    stats.grabs++;
    stats.lastShunt = to;
    events.emit('listener:grabbed', { pos: from, to: { x: to.x, y: to.y, z: to.z } });
    events.emit('scare:triggered', { scareId: 'scare:listener-grab', stinger: 'hit' });
    deps.place(to.x, to.y, to.z, pose.yawRad / DEG);
    // The one that caught them keeps its place: shunted back, the player faces it.
    crowd.moving[i] = 0;
  };

  const system: System = {
    id: 'listeners.move',
    phase: 'update',
    // After the camera rig (0) and the creatures (≤ 39): this frame's view.
    order: 45,
    enabled: true,
    update: (ctx) => {
      nowS = ctx.elapsedS;
      if (!active) return;
      camera.updateMatrixWorld();
      eye.setFromMatrixPosition(camera.matrixWorld);
      proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(proj, camera.coordinateSystem);
      stats.inView = markView(crowd, pose.x, pose.z, nowS, inFrustum, t);
      stats.raysLastFrame = testSight(
        crowd,
        cursors,
        t.observe.raysPerFrame,
        nowS,
        sightBlocked,
        t,
      );
      target.x = pose.x;
      target.y = pose.y;
      target.z = pose.z;
      const reached = moveCrowd(crowd, cursors, nowS, target, t, wards, ground, deps.clock);
      if (reached >= 0 && nowS >= grabReadyS) grab(reached);
      let moving = 0;
      let observed = 0;
      for (let i = 0; i < crowd.count; i++) {
        moving += crowd.moving[i] ?? 0;
        if (crowd.inView[i] === 1 && (crowd.tested[i] === 0 || crowd.seen[i] === 1)) observed++;
      }
      stats.moving = moving;
      stats.observed = observed;
    },
  };

  return {
    system,
    get active() {
      return active;
    },
    setActive(on) {
      if (on === active) return;
      active = on;
      stats.active = on;
      resetObservation(crowd, nowS);
      stats.inView = 0;
      stats.observed = 0;
      stats.moving = 0;
      stats.raysLastFrame = 0;
      events.emit('listeners:changed', { active: on });
    },
    stats: () => ({ ...stats }),
  };
}
