import type { FearTuning } from '@content/tuning/fear';

/**
 * Fear, *Dhadkan* (P14.1, GDD §7.8), pure: the heart's state, stepped by the fear system
 * (`fear.system.ts`) from what surrounds the player and spiked by what happens to them.
 * Hot data (ARCHITECTURE §7): one per session, GameRoot's (saved), mutated in place.
 */
export type FearState = {
  /** The heart rate, `bpm.rest`–`bpm.max`. */
  bpm: number;
  /** BPM from events, fading (on top of the target). */
  spike: number;
  /** The target the heart eased toward at the last step (for the debug graph). */
  target: number;
  /** Seconds alone in the dark (falls while lit or safe). */
  aloneS: number;
  /** Seconds left of a sighting's hold. */
  seenHoldS: number;
  /** Seconds of panic left (0: none). */
  panicS: number;
  /** Seconds until panic may come again. */
  panicCooldownS: number;
  /** The fear system's last read of the surroundings (for the Director; not saved). */
  dark: boolean;
  safe: boolean;
};

export function createFearState(t: FearTuning): FearState {
  return {
    bpm: t.bpm.rest,
    spike: 0,
    target: t.bpm.rest,
    aloneS: 0,
    seenHoldS: 0,
    panicS: 0,
    panicCooldownS: 0,
    dark: false,
    safe: false,
  };
}

/** What surrounds the player this step. */
export type FearInputs = {
  /** No light on or near them (no torch beam, lamps below the dark threshold, night). */
  readonly dark: boolean;
  /** Lit by a lamp (company of a kind): alone time falls. */
  readonly lampLit: boolean;
  /** At a lit shrine or in a lit diya's circle. */
  readonly safe: boolean;
  readonly earsCovered: boolean;
  /** The nearest creature in the world near them, m (Infinity: none). */
  readonly creatureM: number;
  /** A creature in their view and line of sight this step. */
  readonly creatureSeen: boolean;
  /** A creature is chasing them. */
  readonly chased: boolean;
};

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const k = clamp((x - e0) / (e1 - e0), 0, 1);
  return k * k * (3 - 2 * k);
};
const ease = (tauS: number, dt: number): number => (tauS <= 0 ? 1 : 1 - Math.exp(-dt / tauS));

/** The sustained BPM the surroundings call for (before spikes). */
export function fearTarget(s: FearState, i: FearInputs, t: FearTuning): number {
  if (i.safe) return t.bpm.rest;
  const g = t.target;
  let bpm = t.bpm.rest;
  if (i.dark) bpm += g.dark;
  if (i.creatureM < g.creatureRangeM)
    bpm += g.creatureMax * (1 - i.creatureM / g.creatureRangeM) ** 2;
  if (s.seenHoldS > 0) bpm += g.seen;
  if (i.chased) bpm += g.chased;
  bpm += g.alone * smooth(g.aloneFromS, g.aloneFullS, s.aloneS);
  if (i.earsCovered) bpm -= g.earsCovered;
  return clamp(bpm, t.bpm.rest, t.bpm.max);
}

/** What a step did that others act on. */
export type FearStep = {
  /** Panic began this step (GDD §7.8: the camera jerks, the torch may drop). */
  readonly panicked: boolean;
};
const CALM: FearStep = { panicked: false };
const PANICKED: FearStep = { panicked: true };

/**
 * One step of `dt` seconds: timers, the target, the spike's fade, the heart easing toward
 * target + spike (rising fast, falling slowly, faster in light, at a shrine or with the ears
 * covered), then panic at `panic.atBpm`. Frame-rate independent; allocation-free.
 */
export function stepFear(s: FearState, i: FearInputs, dt: number, t: FearTuning): FearStep {
  const g = t.target;
  s.seenHoldS = i.creatureSeen ? g.seenHoldS : Math.max(0, s.seenHoldS - dt);
  s.aloneS =
    i.safe || i.lampLit
      ? Math.max(0, s.aloneS - dt * t.aloneRecoverRate)
      : s.aloneS + (i.dark ? dt : 0);
  s.target = fearTarget(s, i, t);

  const spikeTau = i.safe ? t.spikeTau.safe : i.earsCovered ? t.spikeTau.ears : t.spikeTau.normal;
  s.spike -= s.spike * ease(spikeTau, dt);
  const goal = clamp(s.target + s.spike, t.bpm.rest, t.bpm.max);
  const tau =
    goal > s.bpm
      ? t.tau.rise
      : i.safe
        ? t.tau.fallSafe
        : i.earsCovered
          ? t.tau.fallEars
          : i.dark
            ? t.tau.fall
            : t.tau.fallLit;
  s.bpm = clamp(s.bpm + (goal - s.bpm) * ease(tau, dt), t.bpm.rest, t.bpm.max);

  s.panicCooldownS = Math.max(0, s.panicCooldownS - dt);
  s.panicS = Math.max(0, s.panicS - dt);
  if (s.bpm >= t.panic.atBpm && s.panicCooldownS === 0 && s.panicS === 0) {
    s.panicS = t.panic.durationS;
    s.panicCooldownS = t.panic.cooldownS;
    return PANICKED;
  }
  return CALM;
}

/** A spike of `bpm` (a scare, a call, a scream): added to the fading spike, capped. */
export function fearImpulse(s: FearState, bpm: number, t: FearTuning): void {
  s.spike = clamp(s.spike + bpm, 0, t.spikeMax);
}

/** The heart rate as the screen's 0–1 fear (rest → 0, max → 1). */
export function fear01(bpm: number, t: FearTuning): number {
  return clamp((bpm - t.bpm.rest) / (t.bpm.max - t.bpm.rest), 0, 1);
}

/** Camera sway amplitude at `bpm`, radians (GDD: "slight camera sway" past the fringe). */
export function swayRad(bpm: number, t: FearTuning): number {
  return ((t.sway.maxDeg * Math.PI) / 180) * smooth(t.sway.fromBpm, t.bpm.max, bpm);
}

/** The Director's chance a minute of a hallucination (an apparition that isn't there). */
export function hallucinationPerMin(bpm: number, t: FearTuning): number {
  return t.hallucination.perMinAtMax * smooth(t.hallucination.fromBpm, t.bpm.max, bpm);
}

/**
 * The yaw to turn toward a sound at (sx, sz) from the player at (px, pz) facing `yawRad` (the
 * pose's convention: yaw 0 faces −z, positive turns left), the shortest way round, radians.
 */
export function yawToward(px: number, pz: number, yawRad: number, sx: number, sz: number): number {
  const want = Math.atan2(-(sx - px), -(sz - pz));
  return Math.atan2(Math.sin(want - yawRad), Math.cos(want - yawRad));
}
