import type { CameraTuning } from '@content/tuning/camera';
import type { PlayerTuning } from '@content/tuning/player';
import type { Stance } from './movement';

/**
 * Pure camera-rig math (GDD §7.1): stride, head-bob, the landing spring, smoothing and lean.
 * Frame-rate independent: every function takes the elapsed time.
 */

type Move = PlayerTuning['move'];
type Stride = PlayerTuning['strideM'];

const DEG = Math.PI / 180;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** Speed blend from walk (0) to sprint (1). */
const sprintBlend = (speedMps: number, move: Move): number =>
  clamp01((speedMps - move.walkMps) / (move.sprintMps - move.walkMps));

/** Step length for the stance and actual speed (walk length up to walk speed, then toward sprint). */
export function strideLengthM(
  speedMps: number,
  stance: Stance,
  move: Move,
  stride: Stride,
): number {
  if (stance === 'crouching') return stride.crouch;
  return lerp(stride.walk, stride.sprint, sprintBlend(speedMps, move));
}

/**
 * Footfalls between two step phases: the whole numbers crossed going from `prev` to `next`.
 * The foot of footfall n is left when n is even.
 */
export function footfallsBetween(prev: number, next: number): number {
  return Math.max(0, Math.floor(next) - Math.floor(prev));
}

export type BobAmplitude = { vertical: number; lateral: number; rollRad: number };

/** Head-bob size for the speed: crouch or walk sizes at their speeds (scaled below), up to sprint. */
export function bobAmplitude(
  speedMps: number,
  stance: Stance,
  move: Move,
  bob: CameraTuning['bob'],
  out: BobAmplitude,
): BobAmplitude {
  if (stance === 'crouching') {
    const t = clamp01(speedMps / move.crouchMps);
    out.vertical = bob.verticalM.crouch * t;
    out.lateral = bob.lateralM.crouch * t;
    out.rollRad = 0;
    return out;
  }
  if (speedMps <= move.walkMps) {
    const t = clamp01(speedMps / move.walkMps);
    out.vertical = bob.verticalM.walk * t;
    out.lateral = bob.lateralM.walk * t;
    out.rollRad = bob.rollDeg.walk * DEG * t;
    return out;
  }
  const t = sprintBlend(speedMps, move);
  out.vertical = lerp(bob.verticalM.walk, bob.verticalM.sprint, t);
  out.lateral = lerp(bob.lateralM.walk, bob.lateralM.sprint, t);
  out.rollRad = lerp(bob.rollDeg.walk, bob.rollDeg.sprint, t) * DEG;
  return out;
}

export type BobOffset = { y: number; x: number; rollRad: number };

/**
 * The bob at a step phase (integers are footfalls): lowest at each footfall, one sideways sway
 * (and roll) per two steps. `weight` fades it in and out.
 */
export function bobOffset(
  phase: number,
  amplitude: Readonly<BobAmplitude>,
  weight: number,
  out: BobOffset,
): BobOffset {
  const sway = Math.sin(Math.PI * phase);
  out.y = -amplitude.vertical * weight * 0.5 * (1 + Math.cos(2 * Math.PI * phase));
  out.x = amplitude.lateral * weight * sway;
  out.rollRad = amplitude.rollRad * weight * sway;
  return out;
}

/** Exponential smoothing toward `target` with time constant `timeS` (frame-rate independent). */
export function smoothToward(current: number, target: number, timeS: number, dtS: number): number {
  if (timeS <= 0) return target;
  return current + (target - current) * (1 - Math.exp(-dtS / timeS));
}

/** A critically damped spring around 0 (the landing dip). */
export type Spring = { x: number; v: number };

/** Advances the spring exactly (stable at any step): x(t) = (x₀ + (v₀ + ωx₀)t)·e^(−ωt). */
export function stepSpring(spring: Spring, omega: number, dtS: number): void {
  const decay = Math.exp(-omega * dtS);
  const c = spring.v + omega * spring.x;
  const x = (spring.x + c * dtS) * decay;
  spring.v = (spring.v - omega * c * dtS) * decay;
  spring.x = x;
}

/**
 * Kicks the spring down so its lowest point is the landing dip: a critically damped spring from
 * rest with speed v peaks at v/(ωe), so v = dip·ω·e.
 */
export function kickLanding(
  spring: Spring,
  fallSpeedMps: number,
  landing: CameraTuning['landing'],
  scale: number,
): void {
  const dip = Math.min(landing.maxDipM, fallSpeedMps * landing.dipPerMps) * scale;
  spring.v -= dip * landing.springRadPerS * Math.E;
}

export type LeanPose = { x: number; y: number; rollRad: number };

/**
 * The eye offset for a lean in [−1, 1] (+1 = right): the body tips about the pivot, so the eye
 * moves sideways by sin(angle) and drops a little; the view rolls with it.
 */
export function leanPose(
  lean: number,
  eyeAboveFeetM: number,
  tuning: CameraTuning['lean'],
  out: LeanPose,
): LeanPose {
  const angle = lean * tuning.angleDeg * DEG;
  const arm = Math.max(0, eyeAboveFeetM - tuning.pivotM);
  out.x = Math.sin(angle) * arm;
  out.y = (Math.cos(angle) - 1) * arm;
  // three's roll is counter-clockwise looking forward, so leaning right rolls negative.
  out.rollRad = -angle;
  return out;
}
