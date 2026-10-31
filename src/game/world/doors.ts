import type { DoorTuning } from '@content/tuning/doors';
import type { GeometryData } from '@engine/procgen/geometry';
import type { KitGeometry } from '@game/buildings/kit-types';

/**
 * Hinged doors, the pure part (P10.4, ARCHITECTURE §10.4): a door's state machine (closed,
 * opening, open, closing, locked), its swing curve (ease in and out; a slam accelerates all the
 * way), which side it swings to (away from whoever opens it), a locked door's rattle, and where
 * its leaf stands at an angle. `door-system.ts` gives each door a kinematic body and a mesh and
 * steps these every fixed step, testing each step against the player before taking it.
 *
 * A door's frame is `PrefabDoor`'s: translate(hinge) × rotateY(yaw), the shut leaf running along
 * its +x from the hinge, centred on z = 0. A swing turns the leaf about the hinge line on its face
 * toward the swing (so it clears its own frame), by `angle` toward `side` (+1: the frame's +z).
 */

export const DOOR_STATES = ['closed', 'opening', 'open', 'closing', 'locked'] as const;
export type DoorState = (typeof DOOR_STATES)[number];
/** A side of the door's plane in its frame: +1 its +z side, −1 its −z side. */
export type DoorSide = 1 | -1;
/** What a door did, for the system to announce (`door:opened`, …). */
export type DoorEvent = 'opened' | 'closed' | 'slammed' | 'locked';
export type SwingKind = 'none' | 'open' | 'close' | 'slam';

/** One door's motion, mutated in place (hot data: lives in the door system). */
export type DoorSim = {
  state: DoorState;
  /** How far the leaf is open toward `side`, rad: 0 shut … `openRad`. */
  angle: number;
  side: DoorSide;
  /** The swing under way: from `fromRad` to `toRad` over `durationS`, `elapsedS` in. */
  swing: SwingKind;
  fromRad: number;
  toRad: number;
  durationS: number;
  elapsedS: number;
  /** Time into a locked door's rattle, s; −1 when it isn't rattling. */
  rattleS: number;
  /** Locked while open: it locks when it next shuts. */
  lockOnClose: boolean;
  /** The last step held because the leaf would have touched someone. */
  blocked: boolean;
};

/** `DoorTuning`'s motion in radians and seconds. */
export type DoorMotion = {
  readonly openRad: number;
  readonly swingS: number;
  readonly minSwingS: number;
  readonly easePower: number;
  readonly slamS: number;
  readonly slamPower: number;
  readonly rattleRad: number;
  readonly rattleS: number;
  readonly knocks: number;
};

const DEG = Math.PI / 180;
/** A leaf this close to shut counts as shut (nothing to slam). */
const SHUT_RAD = 1e-4;

export function doorMotion(t: DoorTuning): DoorMotion {
  return {
    openRad: t.openDeg * DEG,
    swingS: t.swingS,
    minSwingS: t.minSwingS,
    easePower: t.easePower,
    slamS: t.slamS,
    slamPower: t.slamPower,
    rattleRad: t.rattle.deg * DEG,
    rattleS: t.rattle.s,
    knocks: t.rattle.knocks,
  };
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** Ease in and out: t^p / (t^p + (1 − t)^p), 0 → 0, ½ → ½, 1 → 1; heavier as `p` grows. */
export function easeInOut(t: number, p: number): number {
  const u = clamp01(t);
  const a = u ** p;
  const b = (1 - u) ** p;
  return a / (a + b);
}

/** Ease in (a slam: accelerating from rest; p = 2 is constant acceleration). */
export function easeIn(t: number, p: number): number {
  return clamp01(t) ** p;
}

/** A door at rest in its prefab state; an open one stands open toward `openSide`. */
export function createDoorSim(
  initial: 'closed' | 'open' | 'locked',
  openSide: DoorSide,
  m: DoorMotion,
): DoorSim {
  return {
    state: initial,
    angle: initial === 'open' ? m.openRad : 0,
    side: openSide,
    swing: 'none',
    fromRad: 0,
    toRad: 0,
    durationS: 0,
    elapsedS: 0,
    rattleS: -1,
    lockOnClose: false,
    blocked: false,
  };
}

/** Which side of the door's plane (x, z) is on, for a door at (hingeX, hingeZ) turned `yawRad`. */
export function sideOf(
  hingeX: number,
  hingeZ: number,
  yawRad: number,
  x: number,
  z: number,
): DoorSide {
  // The frame's +z in world: rotateY(yaw) × (0, 0, 1) = (sin yaw, 0, cos yaw).
  const along = (x - hingeX) * Math.sin(yawRad) + (z - hingeZ) * Math.cos(yawRad);
  return along >= 0 ? 1 : -1;
}

/** The side away from someone at (x, z): a door swings away from whoever opens it. */
export function awaySide(
  hingeX: number,
  hingeZ: number,
  yawRad: number,
  x: number,
  z: number,
): DoorSide {
  return sideOf(hingeX, hingeZ, yawRad, x, z) > 0 ? -1 : 1;
}

/** The side away from a door's `outward` normal (into its rooms): where an open door stands. */
export function inwardSide(yawRad: number, outwardX: number, outwardZ: number): DoorSide {
  return outwardX * Math.sin(yawRad) + outwardZ * Math.cos(yawRad) > 0 ? -1 : 1;
}

function startSwing(d: DoorSim, kind: Exclude<SwingKind, 'none'>, toRad: number, m: DoorMotion) {
  const share = Math.abs(toRad - d.angle) / m.openRad;
  d.swing = kind;
  d.fromRad = d.angle;
  d.toRad = toRad;
  d.elapsedS = 0;
  // A slam accelerates from rest, so its time goes with the root of the distance.
  d.durationS =
    kind === 'slam' ? m.slamS * Math.sqrt(share) : Math.max(m.minSwingS, m.swingS * share);
  d.rattleS = -1;
  d.blocked = false;
}

/**
 * Someone on side −`away` uses the door: a shut one swings open toward `away`; an open or opening
 * one swings shut; a closing one swings open again; a locked one rattles. Returns what to
 * announce (`opened` as it starts to open, `locked` for a try), or null.
 */
export function operateDoor(d: DoorSim, away: DoorSide, m: DoorMotion): DoorEvent | null {
  switch (d.state) {
    case 'locked':
      d.side = away;
      d.rattleS = 0;
      return 'locked';
    case 'closed':
      d.side = away;
      startSwing(d, 'open', m.openRad, m);
      d.state = 'opening';
      return 'opened';
    case 'closing':
      // Caught on its way shut: back open, on the side it was on.
      startSwing(d, 'open', m.openRad, m);
      d.state = 'opening';
      return 'opened';
    case 'opening':
    case 'open':
      startSwing(d, 'close', 0, m);
      d.state = 'closing';
      return null;
  }
}

/** Slams an open (or moving) door shut; false for a shut one. `slammed` comes when it hits. */
export function slamDoor(d: DoorSim, m: DoorMotion): boolean {
  if (d.state === 'closed' || d.state === 'locked' || d.angle <= SHUT_RAD) return false;
  startSwing(d, 'slam', 0, m);
  d.state = 'closing';
  return true;
}

/** Locks (a shut door at once, an open one when it next shuts) or unlocks a door. */
export function lockDoor(d: DoorSim, locked: boolean): void {
  if (locked) {
    if (d.state === 'closed') d.state = 'locked';
    else if (d.state !== 'locked') d.lockOnClose = true;
    return;
  }
  d.lockOnClose = false;
  if (d.state === 'locked') d.state = 'closed';
}

/** The swing's angle `elapsedS` into it. */
export function swingAngle(d: DoorSim, elapsedS: number, m: DoorMotion): number {
  const u = d.durationS > 0 ? elapsedS / d.durationS : 1;
  const e = d.swing === 'slam' ? easeIn(u, m.slamPower) : easeInOut(u, m.easePower);
  return d.fromRad + (d.toRad - d.fromRad) * e;
}

/** A locked door's give `tS` into its rattle: it knocks back on the latch `knocks` times, dying. */
export function rattleAngle(tS: number, m: DoorMotion): number {
  if (tS < 0 || tS >= m.rattleS) return 0;
  const u = tS / m.rattleS;
  return m.rattleRad * Math.abs(Math.sin(Math.PI * m.knocks * u)) * (1 - u);
}

/** Where the leaf is drawn: the swing plus a rattle. */
export function leafAngle(d: DoorSim, m: DoorMotion): number {
  return d.angle + (d.rattleS >= 0 ? rattleAngle(d.rattleS, m) : 0);
}

/**
 * Advances the door by `dtS` (a fixed step). `blocked(angle)` says whether the leaf at that angle
 * (toward `d.side`) would touch someone: if so the step is not taken (the swing holds, a rattle
 * stops). Returns `closed` or `slammed` as the leaf meets the frame, else null.
 */
export function stepDoor(
  d: DoorSim,
  dtS: number,
  m: DoorMotion,
  blocked?: (angle: number) => boolean,
): DoorEvent | null {
  if (d.swing === 'none') {
    d.blocked = false;
    if (d.rattleS < 0) return null;
    const t = d.rattleS + dtS;
    d.rattleS = t >= m.rattleS || blocked?.(d.angle + rattleAngle(t, m)) ? -1 : t;
    return null;
  }
  const elapsed = Math.min(d.durationS, d.elapsedS + dtS);
  const angle = swingAngle(d, elapsed, m);
  if (blocked?.(angle)) {
    d.blocked = true;
    return null;
  }
  d.blocked = false;
  d.elapsedS = elapsed;
  d.angle = angle;
  if (elapsed < d.durationS) return null;
  const kind = d.swing;
  d.swing = 'none';
  d.angle = d.toRad;
  if (d.toRad > 0) {
    d.state = 'open';
    return null;
  }
  d.state = d.lockOnClose ? 'locked' : 'closed';
  d.lockOnClose = false;
  return kind === 'slam' ? 'slammed' : 'closed';
}

/** The leaf's faces either side of its centre plane (both ≥ 0): the hinge line sits on them. */
export type LeafPivots = { readonly plus: number; readonly minus: number };

/** The leaf's frame in world space: a position and a turn about +y. */
export type LeafPose = { x: number; y: number; z: number; yawRad: number };

/**
 * The leaf's frame at `angle` toward `side`, for a door whose frame is translate(hinge) ×
 * rotateY(yaw): rotateY(yaw − side × angle) about the hinge line on the leaf's face toward the
 * swing (`pivots`), so the leaf's corner on that face stays put and the rest clears the frame.
 */
export function leafPose(
  hingeX: number,
  hingeY: number,
  hingeZ: number,
  yawRad: number,
  side: DoorSide,
  angle: number,
  pivots: LeafPivots,
  out: LeafPose,
): LeafPose {
  const k = side * (side > 0 ? pivots.plus : pivots.minus);
  const leafYaw = yawRad - side * angle;
  // pivot = hinge + R(yaw)(0, 0, k); origin = pivot − R(leafYaw)(0, 0, k).
  out.x = hingeX + k * (Math.sin(yawRad) - Math.sin(leafYaw));
  out.y = hingeY;
  out.z = hingeZ + k * (Math.cos(yawRad) - Math.cos(leafYaw));
  out.yawRad = leafYaw;
  return out;
}

/** A point of the leaf's frame in world space at `pose`. */
export function leafPoint(
  pose: LeafPose,
  x: number,
  y: number,
  z: number,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const c = Math.cos(pose.yawRad);
  const s = Math.sin(pose.yawRad);
  out.x = pose.x + x * c + z * s;
  out.y = pose.y + y;
  out.z = pose.z - x * s + z * c;
  return out;
}

/** The axis-aligned bounds of a geometry's positions (the leaf's box in its frame). */
export function geometryBounds(g: GeometryData): {
  min: [number, number, number];
  max: [number, number, number];
} {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const p = g.positions;
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p[i + k] ?? 0;
      if (v < (min[k] ?? 0)) min[k] = v;
      if (v > (max[k] ?? 0)) max[k] = v;
    }
  }
  return { min, max };
}

/**
 * The leaf mirrored through its z = 0 plane, for a left hinge (whose frame is turned half round,
 * so its −z looks in): positions' and normals' z negated, each triangle rewound to stay front-
 * facing. `batchKit` takes rotations and translations only, so the mirror is baked here.
 */
export function mirrorLeafZ(g: KitGeometry): KitGeometry {
  const positions = g.positions.slice();
  const normals = g.normals.slice();
  for (let i = 2; i < positions.length; i += 3) {
    positions[i] = -(positions[i] ?? 0);
    normals[i] = -(normals[i] ?? 0);
  }
  const indices = g.indices.slice();
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const b = indices[i + 1] ?? 0;
    indices[i + 1] = indices[i + 2] ?? 0;
    indices[i + 2] = b;
  }
  return {
    positions,
    normals,
    uvs: g.uvs.slice(),
    indices,
    exposure: g.exposure.slice(),
    uvTurn: g.uvTurn,
  };
}
