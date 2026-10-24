import type { NoiseTuning } from '@content/tuning/noise';
import type { PlayerTuning } from '@content/tuning/player';
import type { SurfaceId } from '@content/world/surfaces';
import type { Stance } from './movement';

type Move = PlayerTuning['move'];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/**
 * Footfall noise radius for the actual ground speed (GDD §7.4), before the surface: crouched up
 * to 1.5 m at crouch speed, standing up to 4 m at walk speed, rising to 16 m at sprint speed.
 * Speeds in between (an analog stick) scale smoothly; still is silent.
 */
export function movementNoiseM(
  speedMps: number,
  stance: Stance,
  move: Move,
  noise: NoiseTuning,
): number {
  if (speedMps < noise.stillMps) return 0;
  const r = noise.radiusM;
  if (stance === 'crouching') return r.crouch * clamp01(speedMps / move.crouchMps);
  if (speedMps <= move.walkMps) return r.walk * (speedMps / move.walkMps);
  return lerp(
    r.walk,
    r.sprint,
    clamp01((speedMps - move.walkMps) / (move.sprintMps - move.walkMps)),
  );
}

/** A surface's loudness factor, times the weather mask (1 until rain arrives in P7). */
export function surfaceFactor(surface: SurfaceId, noise: NoiseTuning, mask = 1): number {
  return noise.surface[surface] * mask;
}

/**
 * Landing noise for an impact at `fallSpeedMps`: the GDD's 8 m for a jump's landing speed
 * (`jumpLandMps`), quieter for small drops (none under `minLandingMps`), capped above.
 */
export function landingNoiseM(
  fallSpeedMps: number,
  jumpLandMps: number,
  noise: NoiseTuning,
): number {
  if (fallSpeedMps < noise.minLandingMps) return 0;
  return noise.radiusM.land * Math.min(noise.maxLandingScale, fallSpeedMps / jumpLandMps);
}
