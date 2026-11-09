import type { LightningTuning } from '@content/tuning/lightning';
import { LIGHTNING_TUNING } from '@content/tuning/lightning';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { Rng } from '@engine/procgen/rng';
import type { GameEventBus, GameEvents } from '@game/events';
import { Vector3 } from 'three/webgpu';
import type { Weather } from './weather';

const DEG = Math.PI / 180;
/** Strokes a strike can hold (the tuning's maximum is checked against it). */
export const MAX_STROKES = 6;
/** Thunders on their way at once; with the minimum gap and the farthest strike, ~7 at most. */
const MAX_THUNDER = 12;
/** A stroke's exponential tail is over (< 0.25 %) after this many decay times. */
const TAIL = 6;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** One flash of light: it rises over `attackS` to `peak`, then dies away over `decayS`. */
export type Stroke = { atS: number; peak: number; attackS: number; decayS: number };

/** A strike (mutable, reused: planning one allocates nothing). */
export type Strike = {
  /** Compass bearing from the player: 0 north (+Z), 90 east (+X). */
  bearingDeg: number;
  distanceM: number;
  /** Brightness of its first stroke (1 at the tuning's reference distance). */
  intensity: number;
  /** One smooth swell, no restrikes (photosensitivity mode). */
  gentle: boolean;
  strokeCount: number;
  readonly strokes: Stroke[];
  /** The cloud's glow after the strokes, a share of `intensity`, from the first stroke. */
  afterglow: Stroke;
  /** Seconds after which it gives no more light. */
  durationS: number;
};

export function createStrike(): Strike {
  const stroke = (): Stroke => ({ atS: 0, peak: 0, attackS: 0, decayS: 1 });
  return {
    bearingDeg: 0,
    distanceM: 0,
    intensity: 0,
    gentle: false,
    strokeCount: 0,
    strokes: Array.from({ length: MAX_STROKES }, stroke),
    afterglow: stroke(),
    durationS: 0,
  };
}

/** A strike's brightness: 1 at `intensity.referenceM`, inversely with distance, clamped. */
export function strikeIntensity(distanceM: number, tuning: LightningTuning): number {
  const { referenceM, min, max } = tuning.intensity;
  return clamp(referenceM / Math.max(distanceM, 1), min, max);
}

/** The elevation the flash lights from: the cloud base over the strike, seen from the player. */
export function strikeElevationDeg(distanceM: number, tuning: LightningTuning): number {
  const [min, max] = tuning.elevationDeg;
  return clamp(Math.atan2(tuning.cloudBaseM, Math.max(distanceM, 1)) / DEG, min, max);
}

/** Unit vector toward compass `bearingDeg` at `elevationDeg` (ARCHITECTURE §10.1 axes). */
export function bearingDirection(bearingDeg: number, elevationDeg: number, out: Vector3): Vector3 {
  const b = bearingDeg * DEG;
  const e = elevationDeg * DEG;
  return out.set(Math.sin(b) * Math.cos(e), Math.sin(e), Math.cos(b) * Math.cos(e));
}

export function thunderDelayS(distanceM: number, tuning: LightningTuning): number {
  return distanceM / tuning.thunder.soundMps;
}

/** Thunder's loudness, 0–1: full within `thunder.referenceM`, then inversely with distance. */
export function thunderLoudness(distanceM: number, tuning: LightningTuning): number {
  return clamp(tuning.thunder.referenceM / Math.max(distanceM, 1), 0, 1);
}

/** The chance of a strike within `dtS` at `perMinute` strikes a minute (a Poisson process). */
export function strikeChance(perMinute: number, dtS: number): number {
  return perMinute > 0 && dtS > 0 ? 1 - Math.exp((-perMinute * dtS) / 60) : 0;
}

/**
 * A random strike distance: uniform over the area of the ring between the tuning's distances, so
 * close strikes are rarer than far ones.
 */
export function strikeDistanceM(u: number, tuning: LightningTuning): number {
  const { minDistanceM: a, maxDistanceM: b } = tuning.strikes;
  return Math.sqrt(a * a + u * (b * b - a * a));
}

export type StrikeOptions = {
  /** Compass bearing from the player (default: random). */
  readonly bearingDeg?: number;
  /** Default: random, from the tuning's ring. */
  readonly distanceM?: number;
  /** The first stroke's brightness (default: from the distance). */
  readonly intensity?: number;
};

/**
 * Plans a strike into `out`: a return stroke and restrikes (weaker, a few tens of milliseconds
 * apart) with the cloud's afterglow; in photosensitivity mode (`gentle`), one slow swell at a
 * fraction of the brightness instead.
 */
export function planStrike(
  rng: Rng,
  options: StrikeOptions,
  gentle: boolean,
  tuning: LightningTuning,
  out: Strike,
): Strike {
  const f = tuning.flash;
  out.bearingDeg = options.bearingDeg ?? rng.range(0, 360);
  out.distanceM = options.distanceM ?? strikeDistanceM(rng.next(), tuning);
  out.intensity = options.intensity ?? strikeIntensity(out.distanceM, tuning);
  out.gentle = gentle;
  const first = out.strokes[0] as Stroke;
  if (gentle) {
    out.strokeCount = 1;
    first.atS = 0;
    first.peak = out.intensity * tuning.gentle.peak;
    first.attackS = tuning.gentle.attackS;
    first.decayS = tuning.gentle.decayS;
    out.afterglow.peak = 0;
  } else {
    out.strokeCount = Math.min(MAX_STROKES, rng.int(f.strokes[0], f.strokes[1] + 1));
    let at = 0;
    for (let i = 0; i < out.strokeCount; i++) {
      const stroke = out.strokes[i] as Stroke;
      if (i > 0) at += rng.range(f.gapS[0], f.gapS[1]);
      stroke.atS = at;
      stroke.peak = out.intensity * (i === 0 ? 1 : rng.range(f.restrike[0], f.restrike[1]));
      stroke.attackS = f.attackS;
      stroke.decayS = rng.range(f.decayS[0], f.decayS[1]);
    }
    out.afterglow.peak = out.intensity * f.afterglow.share;
  }
  out.afterglow.atS = 0;
  out.afterglow.attackS = gentle ? tuning.gentle.attackS : f.attackS;
  out.afterglow.decayS = f.afterglow.decayS;
  let end = out.afterglow.peak > 0 ? out.afterglow.attackS + out.afterglow.decayS * TAIL : 0;
  for (let i = 0; i < out.strokeCount; i++) {
    const s = out.strokes[i] as Stroke;
    end = Math.max(end, s.atS + s.attackS + s.decayS * TAIL);
  }
  out.durationS = end;
  return out;
}

/** A stroke's light `tS` after its strike began; a gentle one rises smoothly (no edge). */
function strokeAt(s: Stroke, tS: number, smooth: boolean): number {
  const local = tS - s.atS;
  if (local < 0 || s.peak <= 0) return 0;
  if (local < s.attackS) {
    const x = local / s.attackS;
    return s.peak * (smooth ? x * x * (3 - 2 * x) : x);
  }
  return s.peak * Math.exp(-(local - s.attackS) / s.decayS);
}

/** The strike's light `tS` seconds after it began (0 once it's over). */
export function strikeBrightness(strike: Strike, tS: number): number {
  if (tS < 0 || tS > strike.durationS) return 0;
  let sum = strokeAt(strike.afterglow, tS, strike.gentle);
  for (let i = 0; i < strike.strokeCount; i++) {
    sum += strokeAt(strike.strokes[i] as Stroke, tS, strike.gentle);
  }
  return sum;
}

/**
 * The brightest the strike gets (its flash's peak), found on a 2 ms grid: what a test can check
 * without sampling frames (a slow renderer's frames step over the strokes' short attacks).
 */
export function strikePeakBrightness(strike: Strike): number {
  let peak = 0;
  for (let t = 0; t <= strike.durationS; t += 0.002) {
    peak = Math.max(peak, strikeBrightness(strike, t));
  }
  return peak;
}

export type Lightning = {
  /** The flash now: 0 dark, 1 a strike at the reference distance (a near one more). */
  readonly flash: number;
  /** Unit vector toward the latest strike's light (the cloud over it). */
  readonly direction: Vector3;
  /** The latest strike (its light may be over). */
  readonly current: Readonly<Strike>;
  /** Strikes so far. */
  readonly strikes: number;
  /** Thunders still on their way, and heard so far. */
  readonly pendingThunder: number;
  readonly thunders: number;
  /** True while the Director holds off the weather's strikes. */
  readonly suppressed: boolean;
  /** Director: a strike now (whatever the weather), random where `options` leaves it open. */
  strike(options?: StrikeOptions): void;
  /** Director: holds off the weather's own strikes (its `strike` still works). */
  suppress(on: boolean): void;
  /** Advances the flash and the thunder by `dtS` real seconds; the weather strikes at random. */
  tick(dtS: number): void;
  /** Debug: hold the flash at `value` toward `bearingDeg` (null: strikes light it again). */
  pinFlash(value: number | null, bearingDeg?: number): void;
  /** Debug: thunders still on their way are never heard; returns how many were dropped. */
  dropThunder(): number;
};

export type LightningOptions = {
  readonly events: GameEventBus;
  /** Its `lightning` value: strikes a minute. */
  readonly weather: Pick<Weather, 'values'>;
  /** Photosensitivity mode (read as each strike is planned). */
  readonly gentle: () => boolean;
  readonly rng: Rng;
  readonly tuning?: LightningTuning;
};

type Thunder = { dueS: number; bearingDeg: number; distanceM: number; loudness: number };

/**
 * Lightning (P7.6, ARCHITECTURE §9.4): strikes at random as often as the weather says (never two
 * within the minimum gap), or when the Director asks; each one's flash follows its strokes, and
 * its thunder arrives by the speed of sound (`lightning:thundered`, played in P9). What a flash
 * lights (the key light with its shadows, the fill, the clouds, the fog) is `WorldAtmosphere`'s.
 * Allocation-free per tick.
 */
export function createLightning(options: LightningOptions): Lightning {
  const { events, weather, gentle, rng } = options;
  const tuning = options.tuning ?? LIGHTNING_TUNING;
  if (tuning.flash.strokes[1] > MAX_STROKES) {
    throw new Error(`lightning: at most ${MAX_STROKES} strokes a strike`);
  }
  const current = createStrike();
  const direction = new Vector3(0, 1, 0);
  const thunder: Thunder[] = Array.from({ length: MAX_THUNDER }, () => ({
    dueS: -1,
    bearingDeg: 0,
    distanceM: 0,
    loudness: 0,
  }));
  let tS = Number.POSITIVE_INFINITY;
  let sinceS = Number.POSITIVE_INFINITY;
  let flash = 0;
  let strikes = 0;
  let pending = 0;
  let thunders = 0;
  let suppressed = false;
  let pinned: number | null = null;

  const begin = (o: StrikeOptions, cause: GameEvents['lightning:struck']['cause']): void => {
    planStrike(rng, o, gentle(), tuning, current);
    bearingDirection(current.bearingDeg, strikeElevationDeg(current.distanceM, tuning), direction);
    tS = 0;
    sinceS = 0;
    strikes++;
    flash = strikeBrightness(current, 0);
    const slot = thunder.find((t) => t.dueS < 0);
    if (slot) {
      slot.dueS = thunderDelayS(current.distanceM, tuning);
      slot.bearingDeg = current.bearingDeg;
      slot.distanceM = current.distanceM;
      slot.loudness = thunderLoudness(current.distanceM, tuning);
      pending++;
    }
    events.emit('lightning:struck', {
      bearingDeg: current.bearingDeg,
      distanceM: current.distanceM,
      intensity: current.intensity,
      cause,
    });
  };

  return {
    get flash() {
      return flash;
    },
    direction,
    current,
    get strikes() {
      return strikes;
    },
    get pendingThunder() {
      return pending;
    },
    get thunders() {
      return thunders;
    },
    get suppressed() {
      return suppressed;
    },
    strike(o = {}) {
      begin(o, 'director');
    },
    suppress(on) {
      suppressed = on;
    },
    dropThunder() {
      const dropped = pending;
      for (const t of thunder) t.dueS = -1;
      pending = 0;
      return dropped;
    },
    pinFlash(value, bearingDeg = 0) {
      pinned = value;
      if (value !== null) {
        bearingDirection(bearingDeg, strikeElevationDeg(tuning.cloudBaseM, tuning), direction);
      }
      flash = pinned ?? strikeBrightness(current, tS);
    },
    tick(dtS) {
      if (dtS <= 0) return;
      tS += dtS;
      sinceS += dtS;
      flash = pinned ?? strikeBrightness(current, tS);
      for (const t of thunder) {
        if (t.dueS < 0) continue;
        t.dueS -= dtS;
        if (t.dueS > 0) continue;
        t.dueS = -1;
        pending--;
        thunders++;
        events.emit('lightning:thundered', {
          bearingDeg: t.bearingDeg,
          distanceM: t.distanceM,
          loudness: t.loudness,
        });
      }
      const minGapS = gentle() ? tuning.gentle.minGapS : tuning.strikes.minGapS;
      if (
        !suppressed &&
        sinceS >= minGapS &&
        rng.next() < strikeChance(weather.values.lightning, dtS)
      ) {
        begin({}, 'weather');
      }
    },
  };
}

/**
 * Runs the lightning in the `update` phase after the weather (it stops while the game is paused)
 * and adds its debug hooks: `__DS__.lightning.{strike(options?), suppress(on), dropThunder()}`,
 * `__DS__.state().lightning` and the Lightning panel folder. Returns the unregister function.
 */
export function registerLightning(scheduler: Scheduler, lightning: Lightning): () => void {
  const removers = [
    scheduler.register({
      id: 'lightning',
      phase: 'update',
      order: -19,
      enabled: true,
      update: (_ctx, dt) => lightning.tick(dt),
    }),
    exposeDebug('lightning', {
      strike: (o?: StrikeOptions) => lightning.strike(o),
      suppress: (on: boolean) => lightning.suppress(on),
      /** Drops the thunders still on their way (a storm's strikes while the world loaded). */
      dropThunder: () => lightning.dropThunder(),
      /** Holds the flash (null: release), for screenshots and tuning. */
      pin: (value: number | null, bearingDeg?: number) => lightning.pinFlash(value, bearingDeg),
    }),
    exposeDebugState('lightning', () => {
      const c = lightning.current;
      return {
        flash: lightning.flash,
        strikes: lightning.strikes,
        pendingThunder: lightning.pendingThunder,
        thunders: lightning.thunders,
        suppressed: lightning.suppressed,
        current: {
          bearingDeg: c.bearingDeg,
          distanceM: c.distanceM,
          intensity: c.intensity,
          gentle: c.gentle,
          strokes: c.strokeCount,
          durationS: c.durationS,
          peak: strikePeakBrightness(c),
        },
      };
    }),
    registerDebugFolder('Lightning', {
      strike: { kind: 'button', run: () => lightning.strike() },
      near: { kind: 'button', run: () => lightning.strike({ distanceM: 900 }) },
      suppress: {
        kind: 'toggle',
        get: () => lightning.suppressed,
        set: (on) => lightning.suppress(on),
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
