import type { PlayerTuning } from '@content/tuning/player';

/**
 * Pure movement math for the player controller (GDD §7.1). No Rapier, no three.js: the controller
 * system feeds these the current state and applies the results through the character controller.
 * Horizontal vectors are `{ x, y }` pairs holding world (x, z).
 */

export type Vec2 = { x: number; y: number };
export type Stance = 'standing' | 'crouching';

type Move = PlayerTuning['move'];
type Body = PlayerTuning['body'];

/** Move input in the unit disk (+x right, +y forward): keys give ±1 per axis, plus the stick. */
export function moveVector(
  right: number,
  left: number,
  forward: number,
  back: number,
  stick: Readonly<Vec2>,
  out: Vec2,
): Vec2 {
  out.x = right - left + stick.x;
  out.y = forward - back + stick.y;
  const length = Math.hypot(out.x, out.y);
  if (length > 1) {
    out.x /= length;
    out.y /= length;
  }
  return out;
}

/** Sprinting needs standing and enough forward input (no sideways or backward sprint). */
export function canSprint(stance: Stance, forward: number, move: Move): boolean {
  return stance === 'standing' && forward >= move.sprintMinForward;
}

/** Top speed for the stance; full input strength reaches it, a half-tilted stick half of it. */
export function topSpeed(stance: Stance, sprinting: boolean, move: Move): number {
  if (stance === 'crouching') return move.crouchMps;
  return sprinting ? move.sprintMps : move.walkMps;
}

/**
 * Local move input turned by the view yaw into a world-space horizontal vector (same length).
 * three.js yaw: a rotation about +y, where yaw 0 faces −z and positive yaw turns left.
 */
export function worldMove(local: Readonly<Vec2>, yawRad: number, out: Vec2): Vec2 {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  // right = (c, −s) and forward = (−s, −c) in world (x, z).
  out.x = c * local.x - s * local.y;
  out.y = -s * local.x - c * local.y;
  return out;
}

/**
 * Moves the horizontal velocity `v` toward the wished velocity. On the ground it accelerates
 * when speeding up and brakes (the stronger decel) when slowing down or turning against the
 * current motion. In the air it only steers, at `airControl` of the ground rate, and keeps its
 * momentum when there's no input.
 */
export function accelerate(
  v: Vec2,
  wish: Readonly<Vec2>,
  grounded: boolean,
  hasInput: boolean,
  move: Move,
  dtS: number,
): void {
  if (!grounded && !hasInput) return;
  const dx = wish.x - v.x;
  const dy = wish.y - v.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;
  const braking = dx * v.x + dy * v.y < 0;
  const rate = grounded
    ? braking
      ? move.decelMps2
      : move.accelMps2
    : move.accelMps2 * move.airControl;
  const step = rate * dtS;
  if (step >= distance) {
    v.x = wish.x;
    v.y = wish.y;
  } else {
    v.x += (dx / distance) * step;
    v.y += (dy / distance) * step;
  }
}

/** Launch speed that peaks at `apexM` under `gravityMps2`. */
export function jumpSpeed(apexM: number, gravityMps2: number): number {
  return Math.sqrt(2 * gravityMps2 * apexM);
}

export type FallStep = { dy: number; vy: number };

/**
 * One step of free fall: displacement and new vertical speed, exact for constant gravity (so a
 * jump peaks at its apex whatever the step size), with the fall speed capped.
 */
export function fall(
  vy: number,
  gravityMps2: number,
  maxFallMps: number,
  dtS: number,
  out: FallStep,
): FallStep {
  out.dy = vy * dtS - 0.5 * gravityMps2 * dtS * dtS;
  out.vy = Math.max(vy - gravityMps2 * dtS, -maxFallMps);
  if (out.vy === -maxFallMps) out.dy = Math.max(out.dy, -maxFallMps * dtS);
  return out;
}

export type JumpTimers = {
  /** Time left to jump after leaving the ground. */
  coyoteS: number;
  /** Time a pressed jump stays wanted (set by the intent system on press). */
  bufferS: number;
};

/** Advances the timers by one step. True when a jump fires now (both timers are then spent). */
export function tickJump(
  timers: JumpTimers,
  grounded: boolean,
  coyoteS: number,
  dtS: number,
): boolean {
  if (grounded) timers.coyoteS = coyoteS;
  if (timers.bufferS > 0 && timers.coyoteS > 0) {
    timers.bufferS = 0;
    timers.coyoteS = 0;
    return true;
  }
  if (!grounded) timers.coyoteS = Math.max(0, timers.coyoteS - dtS);
  timers.bufferS = Math.max(0, timers.bufferS - dtS);
  return false;
}

/** Removes the part of `v` moving into a blocking surface with horizontal normal (nx, nz). */
export function clipVelocity(v: Vec2, nx: number, nz: number): void {
  const length = Math.hypot(nx, nz);
  if (length < 1e-6) return;
  const ux = nx / length;
  const uz = nz / length;
  const into = v.x * ux + v.y * uz;
  if (into >= 0) return;
  v.x -= into * ux;
  v.y -= into * uz;
}

export type CapsuleSize = {
  /** Rapier's capsule half height: half the cylinder part, without the caps. */
  readonly halfHeight: number;
  /** Capsule centre above the feet. */
  readonly centerY: number;
};

export function capsuleFor(stance: Stance, body: Body): CapsuleSize {
  const height = stance === 'crouching' ? body.crouchHeightM : body.standingHeightM;
  return { halfHeight: (height - 2 * body.radiusM) / 2, centerY: height / 2 };
}

export function eyeHeightFor(stance: Stance, body: Body): number {
  return stance === 'crouching' ? body.crouchEyeM : body.standingEyeM;
}
