/**
 * Light flicker profiles (P6.6, ARCHITECTURE §9.3): deterministic functions of time and a per-light
 * seed, so every lamp misbehaves in its own way and the same way every run (replays, tests). The
 * game names its profiles in content; this module only knows the shapes. Each returns a multiplier
 * of the lamp's output: 1 steady, 0 dark, above 1 a surge. Pure and allocation-free.
 */

export type FlickerProfile =
  | { readonly kind: 'steady' }
  /** A small fast unsteadiness (a buzzing tube): ±`depth` at about `hz`. */
  | { readonly kind: 'buzz'; readonly depth: number; readonly hz: number }
  /**
   * A failing sodium lamp: every ~`cycleS` it browns out and goes dark for ~`offS`, then
   * struggles back (stutters over `strikeS`) and warms up to full over `warmS`.
   */
  | {
      readonly kind: 'failing';
      readonly cycleS: number;
      readonly offS: number;
      readonly strikeS: number;
      readonly warmS: number;
    }
  /** Steady, with a surge to `gain` for `durationS` about every `everyS` (and a dip after). */
  | {
      readonly kind: 'surge';
      readonly everyS: number;
      readonly durationS: number;
      readonly gain: number;
    };

/** A hash of an integer and a seed to [0, 1) (Wang-style integer mixing; exact everywhere). */
export function hash01(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise in [0, 1] at `x` (cells of 1). */
function valueNoise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash01(i, seed) * (1 - u) + hash01(i + 1, seed) * u;
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The output multiplier of `profile` at time `t` seconds for a lamp with `seed`. */
/**
 * The lamp's level at `t` (1 steady). `gentle` (photosensitivity mode, P18.5): a failing lamp's
 * strike rises smoothly instead of stuttering on and off (6–24 Hz).
 */
export function flickerAt(
  profile: FlickerProfile,
  t: number,
  seed: number,
  gentle = false,
): number {
  switch (profile.kind) {
    case 'steady':
      return 1;
    case 'buzz': {
      const n = valueNoise(t * profile.hz, seed) + valueNoise(t * profile.hz * 2.7, seed + 7) * 0.5;
      return 1 - profile.depth + profile.depth * 2 * (n / 1.5);
    }
    case 'failing': {
      // Each lamp has its own cycle length and phase; the cycle ends dark-ish and starts dim, so
      // its wrap doesn't jump.
      const cycle = profile.cycleS * (0.7 + 0.6 * hash01(0, seed));
      const local = (t + hash01(1, seed) * cycle) % cycle;
      const { offS, strikeS, warmS } = profile;
      const brownStart = cycle - offS - 0.8;
      const steady = 0.85 + 0.15 * valueNoise(t * 1.3, seed);
      // Sodium lamps come back dim and warm up over a while.
      if (local < warmS) return steady * (0.15 + 0.85 * smooth(local / warmS));
      if (local < brownStart) return steady;
      if (local < cycle - offS) return 0.85 * (1 - smooth((local - brownStart) / 0.8));
      // Dark, then the strike: stuttering on and off, faster as it catches.
      const sinceOff = local - (cycle - offS);
      if (sinceOff < offS - strikeS) return 0;
      const strike = (sinceOff - (offS - strikeS)) / strikeS;
      if (gentle) return 0.5 * smooth(strike);
      const stutter = hash01(Math.floor(t * (6 + 18 * strike)), seed + 13) < 0.25 + 0.6 * strike;
      return stutter ? 0.15 + 0.35 * strike : 0;
    }
    case 'surge': {
      const k = Math.floor(t / profile.everyS);
      const at = k * profile.everyS + hash01(k, seed) * (profile.everyS - profile.durationS * 2);
      const since = t - at;
      if (since < 0 || since > profile.durationS * 2) return 1;
      if (since < profile.durationS) {
        return 1 + (profile.gain - 1) * Math.sin((Math.PI * since) / profile.durationS);
      }
      // A brown dip as the supply recovers.
      return 1 - 0.35 * Math.sin((Math.PI * (since - profile.durationS)) / profile.durationS);
    }
  }
}
