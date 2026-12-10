import type { FlashlightTuning } from '@content/tuning/flashlight';

/**
 * The torch's state and rules (GDD §7.2), pure: one cell gives 6 minutes of light (focus drains
 * 3×), below 15% the beam dims and flickers, and pressing the button rapidly shakes a low cell
 * back to full beam for 6 s, once every 30 s.
 */
export type Flashlight = {
  on: boolean;
  /** The cell's charge, 0 (dead) to 1. */
  charge: number;
  /** Focus beam held (and the light on). */
  focused: boolean;
  /** Seconds of shake boost left: full beam, no flicker. */
  boostS: number;
  /** Seconds until a shake works again. */
  cooldownS: number;
  /** Recent press times, a ring of `shake.presses` slots (−Infinity when empty). */
  readonly presses: number[];
  nextPress: number;
  /** Presses before this time are the tail of a shake, ignored (so mashing leaves it lit). */
  ignoreUntilS: number;
  /** The beam's brightness this frame, 0 to 1 (written by the flashlight system). */
  level: number;
  /** Seconds left of a beam flickering out (panic, P14.1); it goes off at 0. */
  dropS: number;
};

export type PressResult = 'toggled' | 'shaken' | 'ignored';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function createFlashlight(tuning: FlashlightTuning): Flashlight {
  return {
    on: false,
    charge: 1,
    focused: false,
    boostS: 0,
    cooldownS: 0,
    presses: new Array<number>(tuning.shake.presses).fill(Number.NEGATIVE_INFINITY),
    nextPress: 0,
    ignoreUntilS: Number.NEGATIVE_INFINITY,
    level: 0,
    dropS: 0,
  };
}

/** True when the cell is low enough to flicker (and to be shaken). */
export function isLow(f: Readonly<Flashlight>, tuning: FlashlightTuning): boolean {
  return f.charge > 0 && f.charge < tuning.battery.flickerBelow;
}

/**
 * A press of the flashlight button at `nowS`. Usually a toggle; the last of `shake.presses`
 * presses within `shake.windowS` on a low cell is a shake instead (if off cooldown), which always
 * leaves the light on; presses during the next `shake.windowS` are ignored as the shake's tail.
 */
export function pressFlashlight(
  f: Flashlight,
  nowS: number,
  tuning: FlashlightTuning,
): PressResult {
  const { shake } = tuning;
  if (nowS < f.ignoreUntilS) return 'ignored';
  f.presses[f.nextPress] = nowS;
  f.nextPress = (f.nextPress + 1) % f.presses.length;
  const rapid = f.presses.every((t) => nowS - t <= shake.windowS);
  if (rapid && f.cooldownS <= 0 && isLow(f, tuning)) {
    f.on = true;
    f.boostS = shake.boostS;
    f.cooldownS = shake.cooldownS;
    f.ignoreUntilS = nowS + shake.windowS;
    f.presses.fill(Number.NEGATIVE_INFINITY);
    return 'shaken';
  }
  f.on = !f.on;
  return 'toggled';
}

/**
 * Panic's dropped beam (GDD §7.8): a lit torch flickers out over `drop.flickerS` and goes off (the
 * player turns it back on). False when it's off or dead already.
 */
export function dropFlashlight(f: Flashlight, tuning: FlashlightTuning): boolean {
  if (!f.on || f.charge <= 0 || f.dropS > 0) return false;
  f.dropS = tuning.drop.flickerS;
  return true;
}

/**
 * Advances timers and drains the cell while lit. Returns true when a dropped beam went off this
 * tick (the caller says so: `flashlight:toggled`).
 */
export function tickFlashlight(f: Flashlight, dtS: number, tuning: FlashlightTuning): boolean {
  let dropped = false;
  if (f.dropS > 0) {
    f.dropS = Math.max(0, f.dropS - dtS);
    if (f.dropS === 0 && f.on) {
      f.on = false;
      f.focused = false;
      dropped = true;
    }
  }
  f.boostS = Math.max(0, f.boostS - dtS);
  f.cooldownS = Math.max(0, f.cooldownS - dtS);
  if (!f.on || f.charge <= 0) return dropped;
  const drain = f.focused ? tuning.focus.drainScale : 1;
  f.charge = Math.max(0, f.charge - (dtS / tuning.battery.cellS) * drain);
  return dropped;
}

/** A stable pseudo-random value in [0, 1) for an integer (flicker draws). */
function hash01(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Beam brightness in [0, 1] at time `nowS`: 0 off or dead, 1 normally and during a shake boost.
 * A low cell dims toward `lowDim` and drops out at random `rateHz` slots, more often the emptier
 * it is. A function of time only, so it is the same at any frame rate. `gentle` (photosensitivity
 * mode) uses slower, shallower dropouts.
 */
export function beamLevel(
  f: Readonly<Flashlight>,
  nowS: number,
  tuning: FlashlightTuning,
  gentle: boolean,
): number {
  if (!f.on || f.charge <= 0) return 0;
  const { battery, flicker, gentleFlicker } = tuning;
  if (f.dropS > 0) {
    // Flickering out: sparser and dimmer toward the end.
    const left = f.dropS / tuning.drop.flickerS;
    const rateHz = gentle ? gentleFlicker.rateHz : tuning.drop.rateHz;
    const on = hash01(Math.floor(nowS * rateHz) + 7919) < 0.25 + 0.6 * left;
    return on ? 0.3 + 0.7 * left : gentle ? gentleFlicker.dropoutLevel : 0;
  }
  if (f.boostS > 0 || f.charge >= battery.flickerBelow) return 1;
  const fill = f.charge / battery.flickerBelow;
  const dim = lerp(battery.lowDim, 1, fill);
  const rateHz = gentle ? gentleFlicker.rateHz : flicker.rateHz;
  const chance = lerp(flicker.chanceAtEmpty, flicker.chanceAtThreshold, fill);
  const dropout = hash01(Math.floor(nowS * rateHz)) < chance;
  if (!dropout) return dim;
  return dim * (gentle ? gentleFlicker.dropoutLevel : flicker.dropoutLevel);
}

/**
 * The illuminance the eye adapts to (P18.7): the log-average of the beam's illuminance where its
 * metering rays land (`distancesM`; a miss counts at the beam's range), weighted by `weights`
 * (summing to 1). A log-average, as a camera meters, so a post near one ray doesn't adapt the eye
 * to the whole beam. Hits nearer than `minM` count as `minM`.
 */
export function meteredLux(
  intensityCd: number,
  distancesM: readonly number[],
  weights: readonly number[],
  minM: number,
): number {
  if (intensityCd <= 0) return 0;
  let log = 0;
  for (let i = 0; i < distancesM.length; i++) {
    const d = Math.max(minM, distancesM[i] ?? minM);
    log += (weights[i] ?? 0) * Math.log(intensityCd / (d * d));
  }
  return Math.exp(log);
}

/**
 * The torch's intensity scale for a metered illuminance (P18.7): 1 up to `aboveLux`, then
 * `strength` of the excess, in stops, taken away (1 holds the metered light at `aboveLux`).
 */
export function adaptationScale(lux: number, adapt: FlashlightTuning['adapt']): number {
  if (lux <= adapt.aboveLux) return 1;
  return (adapt.aboveLux / lux) ** adapt.strength;
}
