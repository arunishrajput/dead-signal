/**
 * Path following and steering (ARCHITECTURE §15 "Locomotion", P13.5): turns a navmesh path (a list
 * of corners) into believable ground movement: a limited turn rate that drops at speed, turning on
 * the spot for sharp turns, acceleration and braking toward the speed mode the brain picked,
 * slowing into the last corner, corner smoothing by look-ahead, and off-mesh link reporting (doors,
 * ladders). Runs every frame for near creatures; pure, game-agnostic and allocation-free.
 *
 * Conventions (pinned by `steering.test.ts`):
 * - **Heading.** `yawRad` uses the player camera's convention (three's `rotation.y`): yaw 0 faces
 *   −Z and forward is `(−sin yaw, −cos yaw)`; see {@link yawToward}. Distances are horizontal
 *   (x/z): `y` belongs to the caller's ground snap.
 * - **Corners.** A plain corner is passed once the mover is within `lookAheadM` of it (it starts
 *   turning for the next one early: the smoothing). A corner that starts an off-mesh link is passed
 *   within `arriveM` (the mover lines up on the door) and `stepMover` returns its link id, once,
 *   that frame. The last corner is reached within `arriveM`: the mover stops dead (speed 0),
 *   `arrived` turns true and `pathIndex` equals `pathCount`.
 * - **Turning.** At most `turnRateRadPerS(speed)` (the full `turnDegPerS` up to walk speed, divided
 *   by `1 + turnAtSpeed × (speed / walk − 1)` above it). More than `turnInPlaceDeg` off the target
 *   the target speed is 0: the mover brakes and turns on the spot.
 * - **Speed.** Toward `speedsMps[mode]`, at `accelMps2` up and `decelMps2` down, capped by: the
 *   slow-down ramp `mode speed × remaining / slowRadiusM` near the path's end (eased in where it
 *   would brake harder than `decelMps2`, so at sprint it starts a little before `slowRadiusM`), the
 *   braking curve `√(2 × decel × remaining)`, and the turn it can make (the turning circle through
 *   the target: `turn rate × distance / (2 |sin off|)`, so it never orbits a corner).
 * - **Steps.** A frame is integrated in equal substeps of at most 1/60 s, so 30 and 120 Hz trace the
 *   same path to within centimetres.
 */

export type SpeedMode = 'still' | 'creep' | 'walk' | 'run' | 'sprint';

export type MoverTuning = {
  readonly speedsMps: Readonly<Record<SpeedMode, number>>;
  readonly accelMps2: number;
  readonly decelMps2: number;
  /** Max turn rate, deg/s (at walk; scaled down at higher speeds by `turnAtSpeed`). */
  readonly turnDegPerS: number;
  /** 0: the same rate at any speed; 1: half the rate at twice walk speed. */
  readonly turnAtSpeed: number;
  /** Corner look-ahead, m: a plain corner counts as passed within this. */
  readonly lookAheadM: number;
  /** Arrival radius, m: the last corner and link corners count as reached within this. */
  readonly arriveM: number;
  /** Slow down within this distance of the final point. */
  readonly slowRadiusM: number;
  /** Turn on the spot (no forward motion) when the target is more than this off the heading, deg. */
  readonly turnInPlaceDeg: number;
};

/** Mutable mover state (hot data, owned by the creature). */
export type Mover = {
  x: number;
  y: number;
  z: number;
  yawRad: number;
  /** Current ground speed along the heading. */
  speedMps: number;
  mode: SpeedMode;
  /** The path: corners (xyz flat), count, index of the corner being approached. */
  readonly path: Float32Array;
  pathCount: number;
  pathIndex: number;
  /** Off-mesh link id per corner (null = plain), parallel to `path`. */
  readonly links: (string | null)[];
  /** True once the last corner of the current path was reached; `setPath`/`clearPath` reset it. */
  arrived: boolean;
  /** Corners the mover can hold. */
  readonly capacity: number;
};

export type PathPoint = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly link: string | null;
};

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Longest integration substep, s: keeps turning and corner passing alike across frame rates. */
const MAX_SUBSTEP_S = 1 / 60;
/** Below this distance, m, a target is "here" and gives no heading. */
const HERE_M = 1e-4;

/** Signed smallest angle from a to b, radians (−π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d <= -Math.PI) d += TAU;
  else if (d > Math.PI) d -= TAU;
  return d;
}

/** The yaw that faces along (dx, dz) in the mover's convention (yaw 0 faces −Z). */
export function yawToward(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** The turn-rate limit at a ground speed, rad/s (see the module comment). */
export function turnRateRadPerS(t: MoverTuning, speedMps: number): number {
  const base = t.turnDegPerS * DEG;
  const walk = t.speedsMps.walk;
  if (walk <= 0 || speedMps <= walk) return base;
  return base / (1 + t.turnAtSpeed * (speedMps / walk - 1));
}

export function createMover(capacity = 64): Mover {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`createMover: capacity must be an integer ≥ 1 (got ${capacity})`);
  }
  return {
    x: 0,
    y: 0,
    z: 0,
    yawRad: 0,
    speedMps: 0,
    mode: 'walk',
    path: new Float32Array(capacity * 3),
    pathCount: 0,
    pathIndex: 0,
    links: new Array<string | null>(capacity).fill(null),
    arrived: false,
    capacity,
  };
}

/**
 * Copies corners in (from a nav query result), resets the index. Corners past the mover's capacity
 * are dropped (size movers to the nav query's corner limit; the caller replans on arrival).
 */
export function setPath(m: Mover, points: readonly PathPoint[]): void {
  const count = Math.min(points.length, m.capacity);
  for (let i = 0; i < count; i++) {
    const p = points[i] as PathPoint;
    m.path[i * 3] = p.x;
    m.path[i * 3 + 1] = p.y;
    m.path[i * 3 + 2] = p.z;
    m.links[i] = p.link;
  }
  for (let i = count; i < m.pathCount; i++) m.links[i] = null;
  m.pathCount = count;
  m.pathIndex = 0;
  m.arrived = false;
}

export function clearPath(m: Mover): void {
  for (let i = 0; i < m.pathCount; i++) m.links[i] = null;
  m.pathCount = 0;
  m.pathIndex = 0;
  m.arrived = false;
}

// Corner reads index within `pathCount ≤ capacity` by construction; the casts drop the
// `noUncheckedIndexedAccess` undefined.
const cornerX = (m: Mover, i: number): number => m.path[i * 3] as number;
const cornerZ = (m: Mover, i: number): number => m.path[i * 3 + 2] as number;

/** Moves along the heading at the current speed. */
const advanceAlongHeading = (m: Mover, dtS: number): void => {
  m.x -= Math.sin(m.yawRad) * m.speedMps * dtS;
  m.z -= Math.cos(m.yawRad) * m.speedMps * dtS;
};

const brake = (t: MoverTuning, m: Mover, dtS: number): void => {
  m.speedMps = Math.max(0, m.speedMps - t.decelMps2 * dtS);
  advanceAlongHeading(m, dtS);
};

/**
 * The slow-down speed `remainingM` from the end: the linear ramp `k × r` (k = mode speed /
 * slowRadiusM), which asks for a deceleration of `k² × r`. Past the knee where that exceeds
 * `decelMps2` the ramp is eased into the braking parabola, so the mover starts slowing early enough
 * to actually follow it (at sprint, slightly before `slowRadiusM`).
 */
const slowRamp = (t: MoverTuning, modeSpeed: number, remainingM: number): number => {
  const k = modeSpeed / t.slowRadiusM;
  const kneeM = t.decelMps2 / (k * k);
  if (remainingM <= kneeM) return k * remainingM;
  return Math.sqrt(k * k * kneeM * kneeM + 2 * t.decelMps2 * (remainingM - kneeM));
};

/** How far from the end the slow-down can matter, m: past this `remainingAlongPath` stops summing. */
const slowHorizonM = (t: MoverTuning, modeSpeed: number): number =>
  t.slowRadiusM + (modeSpeed * modeSpeed) / (2 * t.decelMps2) + 1;

/**
 * One substep toward (tx, tz), `distM` away, with `remainingM` left to the end of the route: turn,
 * pick the target speed, accelerate or brake, move.
 */
const seek = (
  t: MoverTuning,
  m: Mover,
  tx: number,
  tz: number,
  distM: number,
  remainingM: number,
  dtS: number,
): void => {
  const rate = turnRateRadPerS(t, m.speedMps);
  let offAfter = 0;
  if (distM > HERE_M) {
    const off = angleDelta(m.yawRad, yawToward(tx - m.x, tz - m.z));
    const maxTurn = rate * dtS;
    const turn = Math.min(maxTurn, Math.max(-maxTurn, off));
    m.yawRad = angleDelta(0, m.yawRad + turn);
    offAfter = off - turn;
  }

  const modeSpeed = t.speedsMps[m.mode];
  let target = modeSpeed;
  const absOff = Math.abs(offAfter);
  if (absOff > t.turnInPlaceDeg * DEG) {
    target = 0;
  } else {
    const sinOff = Math.sin(absOff);
    if (sinOff > 1e-6) {
      // The turning circle through the target: radius distM / (2 sin off) at this turn rate.
      const turnable = (turnRateRadPerS(t, target) * distM) / (2 * sinOff);
      if (turnable < target) target = turnable;
    }
    if (t.slowRadiusM > 0 && modeSpeed > 0) {
      const ramp = slowRamp(t, modeSpeed, remainingM);
      if (ramp < target) target = ramp;
    }
    const braking = Math.sqrt(2 * t.decelMps2 * remainingM);
    if (braking < target) target = braking;
  }

  if (m.speedMps < target) m.speedMps = Math.min(target, m.speedMps + t.accelMps2 * dtS);
  else m.speedMps = Math.max(target, m.speedMps - t.decelMps2 * dtS);
  advanceAlongHeading(m, dtS);
};

/**
 * Passes every corner already within reach. Returns a link id when it passes a link corner (it stops
 * there, so one link per call) or reaches a last corner that starts one; else null.
 */
const passCorners = (t: MoverTuning, m: Mover): string | null => {
  while (m.pathIndex < m.pathCount) {
    const i = m.pathIndex;
    const last = i === m.pathCount - 1;
    const link = m.links[i] ?? null;
    const reach = last || link !== null ? t.arriveM : t.lookAheadM;
    const dx = cornerX(m, i) - m.x;
    const dz = cornerZ(m, i) - m.z;
    if (dx * dx + dz * dz > reach * reach) return null;
    m.pathIndex = i + 1;
    if (last) {
      m.arrived = true;
      m.speedMps = 0;
      return link;
    }
    if (link !== null) return link;
  }
  return null;
};

/** Horizontal distance left along the path from the mover, counted only up to `capM`. */
const remainingAlongPath = (m: Mover, capM: number): number => {
  let px = m.x;
  let pz = m.z;
  let sum = 0;
  for (let i = m.pathIndex; i < m.pathCount; i++) {
    const cx = cornerX(m, i);
    const cz = cornerZ(m, i);
    sum += Math.sqrt((cx - px) * (cx - px) + (cz - pz) * (cz - pz));
    if (sum >= capM) return sum;
    px = cx;
    pz = cz;
  }
  return sum;
};

const substeps = (dtS: number): number => Math.max(1, Math.ceil(dtS / MAX_SUBSTEP_S - 1e-9));

/**
 * One step along the path: advances corners within `arriveM` (look-ahead smoothing), turns toward the
 * steering target at the limited rate, accelerates toward the mode's speed (slowing near the end, turning
 * in place for sharp turns), moves x/z. `y` is left to the caller (ground snap). Returns the link id when
 * the mover reaches a corner that starts an off-mesh link (the caller handles the door), else null.
 * Without a path, or once arrived, it only brakes.
 */
export function stepMover(t: MoverTuning, m: Mover, dtS: number): string | null {
  if (dtS <= 0) return null;
  const n = substeps(dtS);
  const h = dtS / n;
  for (let s = 0; s < n; s++) {
    if (m.pathCount === 0 || m.arrived) {
      brake(t, m, h);
      continue;
    }
    const link = passCorners(t, m);
    if (m.arrived) return link;
    const i = m.pathIndex;
    const tx = cornerX(m, i);
    const tz = cornerZ(m, i);
    const distM = Math.sqrt((tx - m.x) * (tx - m.x) + (tz - m.z) * (tz - m.z));
    const remainingM = remainingAlongPath(m, slowHorizonM(t, t.speedsMps[m.mode]));
    seek(t, m, tx, tz, distM, remainingM, h);
    // A link ends the frame here so the caller can deal with the door before moving on.
    if (link !== null) return link;
  }
  return null;
}

/**
 * Seek a point directly (no path): same turning and speed rules, the point being the end (slowing
 * within `slowRadiusM`, braking to a stop within `arriveM`). Leaves the path and `arrived` alone.
 */
export function steerToward(t: MoverTuning, m: Mover, x: number, z: number, dtS: number): void {
  if (dtS <= 0) return;
  const n = substeps(dtS);
  const h = dtS / n;
  for (let s = 0; s < n; s++) {
    const distM = Math.sqrt((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z));
    if (distM <= t.arriveM) brake(t, m, h);
    else seek(t, m, x, z, distM, distM, h);
  }
}
