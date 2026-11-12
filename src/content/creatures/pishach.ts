import type { CreatureKindTuning } from './kind';

/**
 * The Pishach, GDD §8.2: the pack. Poor sight, excellent hearing, scent tracking; light-averse.
 * P14.2b's starting numbers (the GDD's where it gives them); P14.4 adds the pack, the light
 * aversion, the scent and the wound, and tunes them in play.
 */
export type PishachTuning = CreatureKindTuning & {
  /** Game hours they're abroad (night): from `fromHour` through midnight to `untilHour`. */
  readonly activeHours: { readonly fromHour: number; readonly untilHour: number };
  /** A pack of `min`–`max`, one of them the alpha. */
  readonly pack: { readonly min: number; readonly max: number };
  /** They follow the player's path from the last this many seconds (GDD: 30 s). */
  readonly scentS: number;
  /** The focus beam freezes one for this long, s (GDD: 3 s). */
  readonly beamFreezeS: number;
  /** Fire makes them flee within this, m (GDD: 4–6 m). */
  readonly fireFleeM: number;
  /** Ordinary light only slows them: speeds × this (GDD: −20 %). */
  readonly litSpeedScale: number;
  /** A hit within this reach wounds (a second kills, GDD §7.7), m. */
  readonly hitM: number;
};

export const PISHACH_TUNING: PishachTuning = {
  activeHours: { fromHour: 20, untilHour: 4.5 },
  // GDD: poor sight, 60° and 10 m.
  sight: {
    coneDeg: 60,
    rangeM: 10,
    litRangeM: 14,
    crouchDarkRangeM: 4,
    edgeWeight: 0.4,
    closeM: 1.5,
  },
  // GDD: excellent hearing.
  hearing: { radiusScale: 1.5, occlusionFactor: 0.6 },
  awareness: {
    sightGainPerS: 0.6,
    distanceFalloffPow: 1,
    distanceFloor: 0.3,
    hearingImpulse: 0.45,
    holdS: 5,
    decayPerS: 0.08,
    suspicious: 0.3,
    alerted: 0.7,
  },
  eyeM: 0.9,
  crawlEyeM: 0.6,
  mover: {
    speedsMps: { still: 0, creep: 1, walk: 1.8, run: 5.2, sprint: 6.4 },
    accelMps2: 10,
    decelMps2: 14,
    turnDegPerS: 300,
    turnAtSpeed: 0.5,
    lookAheadM: 1,
    arriveM: 0.5,
    slowRadiusM: 1.2,
    turnInPlaceDeg: 120,
  },
  gentleChaseScale: 0.8,
  catch: { screamS: 0.7 },
  pack: { min: 3, max: 5 },
  scentS: 30,
  beamFreezeS: 3,
  fireFleeM: 5,
  litSpeedScale: 0.8,
  hitM: 1.2,
};
