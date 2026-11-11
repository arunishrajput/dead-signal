/**
 * The wrong-motion layers (P13.5, GDD §8.1 "moving *almost* right"): seeded and frame-rate
 * independent, so the same seed and wrongness give the same events at the same times however the
 * frames fall.
 *
 * - **Stutter:** at moments drawn from an exponential gap (mean `meanGapS / wrongness`, at least
 *   `minGapS`), the body holds its pose for `holdS`, then snaps to the current one.
 * - **Twitch:** at its own moments, one upper-body joint gets an offset about a random axis that
 *   snaps in at up to `maxDeg × wrongness` and decays with `decayS`.
 * - **Irregular cadence:** each stride cycle's rate is scaled by 1 ± `cadenceJitter × wrongness`,
 *   drawn from the cycle's index (a hash, so it doesn't depend on when it's asked).
 *
 * Events are scheduled on the simulation clock: `stepWrong(w, t, nowS, wrongness)` fires every
 * event up to `nowS`. Wrongness 0 schedules nothing (a pending event stays pending until it's due).
 */
import type { Rng } from '@engine/procgen/rng';
import { createRng, hashSeed } from '@engine/procgen/rng';

export type WrongTuning = {
  readonly stutter: {
    readonly meanGapS: number;
    readonly minGapS: number;
    readonly holdS: { readonly min: number; readonly max: number };
  };
  readonly twitch: {
    readonly meanGapS: number;
    readonly minGapS: number;
    readonly maxDeg: number;
    readonly decayS: number;
    readonly bones: readonly string[];
  };
  readonly cadenceJitter: number;
};

export type WrongLayers = {
  readonly seed: number;
  readonly stutterRng: Rng;
  readonly twitchRng: Rng;
  /** Next stutter's start, s (Infinity until wrongness first rises). */
  nextStutterS: number;
  stutterFromS: number;
  stutterUntilS: number;
  nextTwitchS: number;
  /** The latest twitch: when, which bone (index into the tuning's list), axis, amplitude. */
  twitchAtS: number;
  twitchBone: number;
  twitchAxisX: number;
  twitchAxisY: number;
  twitchAxisZ: number;
  twitchRad: number;
  /** Events fired so far (debug stats). */
  stutters: number;
  twitches: number;
};

export function createWrongLayers(seed: number): WrongLayers {
  return {
    seed,
    stutterRng: createRng('wrong-stutter', seed),
    twitchRng: createRng('wrong-twitch', seed),
    nextStutterS: Number.POSITIVE_INFINITY,
    stutterFromS: Number.NEGATIVE_INFINITY,
    stutterUntilS: Number.NEGATIVE_INFINITY,
    nextTwitchS: Number.POSITIVE_INFINITY,
    twitchAtS: Number.NEGATIVE_INFINITY,
    twitchBone: 0,
    twitchAxisX: 1,
    twitchAxisY: 0,
    twitchAxisZ: 0,
    twitchRad: 0,
    stutters: 0,
    twitches: 0,
  };
}

const DEG = Math.PI / 180;

function gap(rng: Rng, meanAtFull: number, minS: number, wrongness: number): number {
  const mean = meanAtFull / wrongness;
  return Math.max(minS, -Math.log(1 - rng.next()) * mean);
}

/** Fires every event due by `nowS`; schedules the next ones at the current wrongness. */
export function stepWrong(w: WrongLayers, t: WrongTuning, nowS: number, wrongness: number): void {
  const on = wrongness > 1e-3;
  if (!on) return;
  if (w.nextStutterS === Number.POSITIVE_INFINITY) {
    w.nextStutterS = nowS + gap(w.stutterRng, t.stutter.meanGapS, t.stutter.minGapS, wrongness);
  }
  if (w.nextTwitchS === Number.POSITIVE_INFINITY) {
    w.nextTwitchS = nowS + gap(w.twitchRng, t.twitch.meanGapS, t.twitch.minGapS, wrongness);
  }
  while (w.nextStutterS <= nowS) {
    const r = w.stutterRng;
    w.stutterFromS = w.nextStutterS;
    w.stutterUntilS = w.stutterFromS + r.range(t.stutter.holdS.min, t.stutter.holdS.max);
    w.stutters++;
    w.nextStutterS = w.stutterUntilS + gap(r, t.stutter.meanGapS, t.stutter.minGapS, wrongness);
  }
  while (w.nextTwitchS <= nowS) {
    const r = w.twitchRng;
    w.twitchAtS = w.nextTwitchS;
    w.twitchBone = r.int(0, Math.max(1, t.twitch.bones.length));
    // A uniform axis on the sphere.
    const z = r.range(-1, 1);
    const a = r.range(0, Math.PI * 2);
    const rho = Math.sqrt(1 - z * z);
    w.twitchAxisX = rho * Math.cos(a);
    w.twitchAxisY = rho * Math.sin(a);
    w.twitchAxisZ = z;
    w.twitchRad = t.twitch.maxDeg * DEG * wrongness * r.range(0.5, 1);
    w.twitches++;
    w.nextTwitchS = w.twitchAtS + gap(r, t.twitch.meanGapS, t.twitch.minGapS, wrongness);
  }
}

/** True while a stutter holds the pose at `nowS`. */
export function stuttering(w: WrongLayers, nowS: number): boolean {
  return nowS >= w.stutterFromS && nowS < w.stutterUntilS;
}

/** The latest twitch's angle at `nowS` (it snaps in, then decays). */
export function twitchAngle(w: WrongLayers, t: WrongTuning, nowS: number): number {
  const since = nowS - w.twitchAtS;
  if (since < 0 || !Number.isFinite(since)) return 0;
  return w.twitchRad * Math.exp(-since / t.twitch.decayS);
}

/** The cadence scale for stride cycle `cycle`: 1 ± jitter × wrongness, fixed per cycle. */
export function cadenceScale(
  w: WrongLayers,
  t: WrongTuning,
  cycle: number,
  wrongness: number,
): number {
  const u = hashSeed('wrong-cadence', w.seed, cycle) / 0x100000000;
  return 1 + (u * 2 - 1) * t.cadenceJitter * Math.min(1, Math.max(0, wrongness));
}
