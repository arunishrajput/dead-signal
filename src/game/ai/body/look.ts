/**
 * Head look-at (P13.5): the yaw and pitch to a target in the body's frame, clamped to the neck's
 * limits, and how the head gets there. Calm, it follows smoothly; at high wrongness its limits
 * widen past anything natural and it stops following: it holds, then snaps the whole way once
 * the target is far enough off. Pure; frame-rate independent.
 *
 * Yaw is positive to the left (the creatures' convention), pitch positive up.
 */

export type LookLimits = {
  readonly yawLimitRad: number;
  readonly pitchUpRad: number;
  readonly pitchDownRad: number;
  readonly wrongYawRad: number;
  readonly wrongPitchRad: number;
};

export type HeadTurn = { yaw: number; pitch: number };

export type HeadFollow = {
  readonly followPerS: number;
  /** At or above this wrongness the head holds and snaps. */
  readonly snapFrom: number;
  readonly snapErrorRad: number;
};

/**
 * Yaw and pitch from a body facing `bodyYawRad` to the direction (dx, dy, dz), unclamped. Yaw is
 * relative to the facing, in (−π, π].
 */
export function lookAngles(
  bodyYawRad: number,
  dx: number,
  dy: number,
  dz: number,
  out: HeadTurn,
): HeadTurn {
  const world = Math.atan2(-dx, -dz);
  let yaw = world - bodyYawRad;
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  out.yaw = yaw;
  out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  return out;
}

/** The limits at a wrongness: natural up to 0.6, widening to the wrong limits at 1. */
export function clampLook(turn: HeadTurn, limits: LookLimits, wrongness: number): HeadTurn {
  const w = Math.min(1, Math.max(0, (wrongness - 0.6) / 0.4));
  const yawMax = limits.yawLimitRad + (limits.wrongYawRad - limits.yawLimitRad) * w;
  const up = limits.pitchUpRad + (limits.wrongPitchRad - limits.pitchUpRad) * w;
  const down = limits.pitchDownRad + (limits.wrongPitchRad - limits.pitchDownRad) * w;
  turn.yaw = Math.min(yawMax, Math.max(-yawMax, turn.yaw));
  turn.pitch = Math.min(up, Math.max(-down, turn.pitch));
  return turn;
}

/**
 * Moves `head` toward `target` over `dtS`: an exponential follow while calm, a hold-then-snap
 * at or above `snapFrom` wrongness. Returns true on a frame it snapped.
 */
export function followHead(
  head: HeadTurn,
  target: HeadTurn,
  f: HeadFollow,
  wrongness: number,
  dtS: number,
): boolean {
  if (wrongness >= f.snapFrom) {
    const off = Math.hypot(target.yaw - head.yaw, target.pitch - head.pitch);
    if (off >= f.snapErrorRad) {
      head.yaw = target.yaw;
      head.pitch = target.pitch;
      return true;
    }
    return false;
  }
  const k = 1 - Math.exp(-f.followPerS * dtS);
  head.yaw += (target.yaw - head.yaw) * k;
  head.pitch += (target.pitch - head.pitch) * k;
  return false;
}
