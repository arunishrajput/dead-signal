/**
 * The stride planner and foot lock (P13.5): when each limb steps, where it lands, and where a
 * planted one stays. Pure and allocation-free per step (state preallocated by `createStride`).
 *
 * - **Cycle.** One phase in [0, 1) advances by `dt / periodS` (× a per-cycle cadence scale, the
 *   wrong-motion layer's irregular cadence). Limb `i`'s own phase is `phase + offset[i]`; it's
 *   planted while that is below `duty`, swinging after.
 * - **Foot lock.** A limb that plants keeps its plant point, unchanged, until its swing starts:
 *   its target is that point, whatever the root does.
 * - **Landing.** A swinging limb heads for a point predicted from the root's velocity: its home
 *   (beside the root, rotated by the yaw) plus the velocity × (the swing left + half a stance),
 *   so the foot is under its home at mid-stance. Capped at `maxLeadM` ahead of home. The target
 *   lifts by `stepHeightM` × sin(π s) over the swing.
 * - **Standing.** Below `stopSpeedMps` the cycle advances only while a limb swings or a planted
 *   limb is farther than `restepM` from its home (turning on the spot); a limb whose swing comes
 *   while it's near home skips that step and stays planted.
 *
 * Yaw convention: the creatures' (yaw 0 faces −Z; forward = (−sin, −cos), right = (cos, −sin)).
 */

export type StrideLimb = {
  /** True while planted (locked). */
  planted: boolean;
  /** The limb's target this frame: the plant point while planted, else the swing position. */
  x: number;
  y: number;
  z: number;
  /** Where it planted (valid while planted). */
  plantX: number;
  plantY: number;
  plantZ: number;
  /** Where its swing started. */
  liftX: number;
  liftY: number;
  liftZ: number;
  /** Plants so far. */
  steps: number;
  /** Simulation time of the latest plant. */
  plantedAtS: number;
};

export type Stride = {
  phase: number;
  /** Whole cycles completed (the irregular cadence draws one scale per cycle). */
  cycle: number;
  timeS: number;
  readonly limbs: StrideLimb[];
  /** Phase offset per limb. */
  readonly offsets: Float64Array;
  /** Was the limb in its stance window last step (swing transitions are edges). */
  readonly inStance: Uint8Array;
};

/** Per-step inputs; `homes` holds (lateral, forward) per limb in the root's frame. */
export type StrideInput = {
  x: number;
  y: number;
  z: number;
  yawRad: number;
  /** World velocity of the root, m/s. */
  vx: number;
  vz: number;
  speedMps: number;
  periodS: number;
  duty: number;
  stepHeightM: number;
  /** Multiplies the phase rate for this cycle (1 = steady). */
  cadenceScale: number;
  homes: Float64Array;
  /** Which limbs take part (others hold their last plant). */
  active: Uint8Array;
  ground: (x: number, z: number) => number;
};

export type StrideTuning = {
  readonly stopSpeedMps: number;
  readonly restepM: number;
  readonly maxLeadM: number;
};

export function createStride(offsets: readonly number[]): Stride {
  return {
    phase: 0,
    cycle: 0,
    timeS: 0,
    limbs: offsets.map(() => ({
      planted: true,
      x: 0,
      y: 0,
      z: 0,
      plantX: 0,
      plantY: 0,
      plantZ: 0,
      liftX: 0,
      liftY: 0,
      liftZ: 0,
      steps: 0,
      plantedAtS: 0,
    })),
    offsets: Float64Array.from(offsets),
    inStance: new Uint8Array(offsets.length).fill(1),
  };
}

/** Plants every limb at its home (spawn, teleport): no stepping in from far away. */
export function resetStride(s: Stride, input: StrideInput): void {
  s.phase = 0;
  s.cycle = 0;
  for (let i = 0; i < s.limbs.length; i++) {
    const l = s.limbs[i] as StrideLimb;
    homeOf(input, i, _home);
    plant(l, _home.x, input.ground(_home.x, _home.z), _home.z, s.timeS, false);
    s.inStance[i] = 1;
  }
}

const _home = { x: 0, z: 0 };

function homeOf(input: StrideInput, i: number, out: { x: number; z: number }): void {
  const lateral = input.homes[i * 2] ?? 0;
  const forward = input.homes[i * 2 + 1] ?? 0;
  const s = Math.sin(input.yawRad);
  const c = Math.cos(input.yawRad);
  // right = (cos, −sin), forward = (−sin, −cos)
  out.x = input.x + c * lateral - s * forward;
  out.z = input.z - s * lateral - c * forward;
}

function plant(l: StrideLimb, x: number, y: number, z: number, nowS: number, count: boolean): void {
  l.planted = true;
  l.plantX = x;
  l.plantY = y;
  l.plantZ = z;
  l.x = x;
  l.y = y;
  l.z = z;
  l.plantedAtS = nowS;
  if (count) l.steps++;
}

function localPhase(s: Stride, i: number): number {
  const p = s.phase + (s.offsets[i] ?? 0);
  return p - Math.floor(p);
}

/** Advances the cycle by `dtS` and updates every limb's target. */
export function stepStride(s: Stride, t: StrideTuning, input: StrideInput, dtS: number): void {
  s.timeS += dtS;
  const moving = input.speedMps >= t.stopSpeedMps;
  let advance = moving;
  if (!advance) {
    for (let i = 0; i < s.limbs.length; i++) {
      if (input.active[i] !== 1) continue;
      const l = s.limbs[i] as StrideLimb;
      if (!l.planted) {
        advance = true;
        break;
      }
      homeOf(input, i, _home);
      if (Math.hypot(l.plantX - _home.x, l.plantZ - _home.z) > t.restepM) {
        advance = true;
        break;
      }
    }
  }
  if (advance && input.periodS > 0) {
    const next = s.phase + (dtS / input.periodS) * input.cadenceScale;
    if (next >= 1) s.cycle += Math.floor(next);
    s.phase = next - Math.floor(next);
  }

  const duty = Math.min(0.95, Math.max(0.05, input.duty));
  const swingS = ((1 - duty) * input.periodS) / Math.max(0.05, input.cadenceScale);
  const stanceS = (duty * input.periodS) / Math.max(0.05, input.cadenceScale);
  for (let i = 0; i < s.limbs.length; i++) {
    const l = s.limbs[i] as StrideLimb;
    if (input.active[i] !== 1) continue;
    const p = localPhase(s, i);
    const stance = p < duty;
    const was = s.inStance[i] === 1;
    s.inStance[i] = stance ? 1 : 0;
    homeOf(input, i, _home);
    if (stance) {
      if (!l.planted) {
        // Touchdown: lock where the swing put it, on the ground.
        plant(l, l.x, input.ground(l.x, l.z), l.z, s.timeS, true);
      }
      continue;
    }
    if (was && l.planted) {
      // The swing window opened: lift off, unless standing near home (skip this step).
      const far = Math.hypot(l.plantX - _home.x, l.plantZ - _home.z) > t.restepM;
      if (!moving && !far) continue;
      l.planted = false;
      l.liftX = l.plantX;
      l.liftY = l.plantY;
      l.liftZ = l.plantZ;
    }
    if (l.planted) continue; // a skipped step holds until the next stance
    const sw = Math.min(1, (p - duty) / (1 - duty));
    const remainS = (1 - sw) * swingS + stanceS * 0.5;
    let leadX = input.vx * remainS;
    let leadZ = input.vz * remainS;
    const lead = Math.hypot(leadX, leadZ);
    if (lead > t.maxLeadM) {
      leadX *= t.maxLeadM / lead;
      leadZ *= t.maxLeadM / lead;
    }
    const landX = _home.x + leadX;
    const landZ = _home.z + leadZ;
    const landY = input.ground(landX, landZ);
    const e = sw * sw * (3 - 2 * sw);
    l.x = l.liftX + (landX - l.liftX) * e;
    l.z = l.liftZ + (landZ - l.liftZ) * e;
    l.y = l.liftY + (landY - l.liftY) * e + input.stepHeightM * Math.sin(Math.PI * sw);
  }
}

/** The gait row for a speed, interpolated between the table's rows (clamped at its ends). */
export function gaitAt(
  table: readonly {
    readonly speedMps: number;
    readonly periodS: number;
    readonly duty: number;
    readonly stepHeightM: number;
  }[],
  speedMps: number,
  out: { periodS: number; duty: number; stepHeightM: number },
): void {
  const first = table[0];
  if (first === undefined) throw new Error('gaitAt: empty table');
  let lo = first;
  let hi = first;
  for (let i = 0; i < table.length; i++) {
    const row = table[i] as (typeof table)[number];
    if (row.speedMps <= speedMps) lo = row;
    if (row.speedMps >= speedMps) {
      hi = row;
      break;
    }
    hi = row;
  }
  const span = hi.speedMps - lo.speedMps;
  const f = span > 1e-9 ? Math.min(1, Math.max(0, (speedMps - lo.speedMps) / span)) : 0;
  out.periodS = lo.periodS + (hi.periodS - lo.periodS) * f;
  out.duty = lo.duty + (hi.duty - lo.duty) * f;
  out.stepHeightM = lo.stepHeightM + (hi.stepHeightM - lo.stepHeightM) * f;
}
