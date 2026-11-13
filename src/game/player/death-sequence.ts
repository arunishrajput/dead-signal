import type { DeathSequenceDef } from '@content/tuning/death';

/**
 * A death sequence's camera at time `t` (P14.8), pure: the view turns from where it faced toward
 * the killer in `turnS` (eased, the shortest way), shakes (strongest at the turn, fading), then
 * tips and falls over the rest. Writes `out`; yaw convention: 0 faces −z, positive turns left.
 */
export type DeathPose = {
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  /** How far the eye has dropped, m. */
  dropM: number;
  /** 0–1: the screen's static and vignette follow this (the sequence's progress, eased). */
  dark: number;
};

const DEG = Math.PI / 180;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

export function createDeathPose(): DeathPose {
  return { yawRad: 0, pitchRad: 0, rollRad: 0, dropM: 0, dark: 0 };
}

/**
 * The pose at `t` seconds into `def`, from a view that faced `fromYawRad` / `fromPitchRad`
 * toward a killer at bearing `towardYawRad` (null: no killer to face; it stays). `seed` varies the
 * shake.
 */
export function deathPoseAt(
  def: DeathSequenceDef,
  t: number,
  fromYawRad: number,
  fromPitchRad: number,
  towardYawRad: number | null,
  seed: number,
  out: DeathPose,
): DeathPose {
  const turn = smooth(t / Math.max(1e-3, def.turnS));
  const delta =
    towardYawRad === null
      ? 0
      : Math.atan2(Math.sin(towardYawRad - fromYawRad), Math.cos(towardYawRad - fromYawRad));
  const fall = smooth((t - def.turnS) / Math.max(1e-3, def.durationS - def.turnS));
  const shakeAmp = def.shakeDeg * DEG * Math.max(0, 1 - t / def.durationS) * clamp01(t / 0.05);
  const shakeYaw = shakeAmp * Math.sin(t * 61 + seed);
  const shakePitch = shakeAmp * 0.7 * Math.sin(t * 47 + seed * 1.7);
  out.yawRad = fromYawRad + delta * turn + shakeYaw;
  // From where they looked to level at the turn, then to the sequence's end pitch as they fall.
  out.pitchRad = fromPitchRad * (1 - turn) + def.pitchDeg * DEG * fall + shakePitch;
  out.rollRad = def.rollDeg * DEG * fall;
  out.dropM = def.dropM * fall;
  out.dark = smooth(t / def.durationS);
  return out;
}
