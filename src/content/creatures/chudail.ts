import type { AwarenessTuning, HearingTuning, SightTuning } from '@engine/ai/perception';
import type { MoverTuning } from '@engine/ai/steering';

/**
 * The Chudail (Kamini), GDD §8.1: the stalker. Her senses, speeds and the numbers each brain state
 * uses (`game/ai/chudail/`). GDD values where the GDD gives them; the rest are starting points
 * tuned in play (P13.7) and noted as such.
 */
export type ChudailTuning = {
  /** Game hours she's abroad: from `fromHour` through midnight to `untilHour` (GDD: 20:00–04:30). */
  readonly activeHours: { readonly fromHour: number; readonly untilHour: number };
  readonly sight: SightTuning;
  readonly hearing: HearingTuning;
  readonly awareness: AwarenessTuning;
  /** Eye height above her feet, m (upright; crawling, `crawlEyeM`). */
  readonly eyeM: number;
  readonly crawlEyeM: number;
  readonly mover: MoverTuning;
  /** Gentle mode (`accessibility.gentle`, "slower chases"): her run and sprint × this. */
  readonly gentleChaseScale: number;
  readonly wander: {
    /** How far from where she stands a wander leg goes, m. */
    readonly legM: { readonly min: number; readonly max: number };
    /** Pause between legs, s. */
    readonly pauseS: { readonly min: number; readonly max: number };
    /** Keeps her this close to the player while she wanders unaware (the Director's leash, GDD §9), m. */
    readonly leashM: number;
  };
  readonly lure: {
    /** The chance a wander leg's end starts a lure instead (when the player is in range). */
    readonly chance: number;
    /** The player must be within this distance for a lure, m. */
    readonly playerWithinM: number;
    /** The cry comes from this far ahead of the player (along their heading), m. */
    readonly aheadM: number;
    /** She waits in ambush this far from the cry, off to one side, m. */
    readonly ambushOffsetM: number;
    /** Cries this often while luring, s; the lure ends after `waitS`. */
    readonly cryEveryS: number;
    readonly waitS: number;
    /** At least this long between lures, s. */
    readonly cooldownS: number;
  };
  readonly investigate: {
    /** Lingers at the place she heard or glimpsed you, s, looking about. */
    readonly lingerS: number;
    /** Gives up after this long in all, s. */
    readonly maxS: number;
  };
  readonly stalk: {
    /** Keeps this far behind the player, m (out of sight when she can). */
    readonly keepM: { readonly min: number; readonly max: number };
    /** Closer than this she gives chase, m. */
    readonly chaseWithinM: number;
    /** Stalks at most this long before she gives chase or loses interest, s. */
    readonly maxS: number;
  };
  readonly chase: {
    /** All-fours bursts (sprint, 7.2 m/s; GDD: 4 s at most) and the rest between them, s. */
    readonly burstS: number;
    readonly burstRestS: number;
    /** Out of sight this long, she goes to search where she lost you, s. */
    readonly loseSightS: number;
    /** Re-paths to the player at this rate while chasing, Hz. */
    readonly repathHz: number;
    /** A catch within this distance of the player's feet (and in sight, not hidden), m. */
    readonly catchM: number;
  };
  readonly search: {
    /** Hide spots within this distance of where she lost you are candidates, m. */
    readonly radiusM: number;
    /** At most this many spots checked per search. */
    readonly maxSpots: number;
    /** Time at a spot opening it, s. */
    readonly checkS: number;
    /** She must stand this close to a spot's front to open it (else it's out of reach), m. */
    readonly reachM: number;
    /** Walks about the last known place for this long when no spot is left, s. */
    readonly sweepS: number;
    /** The search ends after this long in all, s. */
    readonly maxS: number;
    /** A spot she learnt within this long (breathing heard in it, P14.7) is searched at once, s. */
    readonly heardSpotS: number;
  };
  readonly catch: {
    /** The scream before the screen goes (the death sequence placeholder), s. */
    readonly screamS: number;
  };
  readonly iron: {
    /** A nail brandished within this distance repels her (GDD §7.6: < 2 m; consumed). */
    readonly brandishM: number;
  };
  readonly retreat: {
    /** Flees this far from the player before she's gone, m. */
    readonly fleeM: number;
    /** After being repelled she stays away this long before she can come back, s. */
    readonly awayS: number;
  };
  /** How "wrong" her motion reads (the body's wrongness, 0–1) per mood. */
  readonly wrongness: {
    readonly calm: number;
    readonly stalking: number;
    readonly hunting: number;
  };
};

export const CHUDAIL_TUNING: ChudailTuning = {
  activeHours: { fromHour: 20, untilHour: 4.5 },
  sight: {
    coneDeg: 75,
    rangeM: 30,
    litRangeM: 40,
    crouchDarkRangeM: 6,
    edgeWeight: 0.35,
    closeM: 1.5,
  },
  hearing: { radiusScale: 1.3, occlusionFactor: 0.6 },
  // Full sight fills awareness in 2 s (suspicious at 0.6 s, alerted at 1.5 s); one full-strength
  // noise makes her suspicious, two nearly alert her (P13-T2's starting numbers).
  awareness: {
    sightGainPerS: 0.5,
    distanceFalloffPow: 1,
    distanceFloor: 0.2,
    hearingImpulse: 0.35,
    holdS: 4,
    decayPerS: 0.1,
    suspicious: 0.3,
    alerted: 0.75,
  },
  eyeM: 1.55,
  crawlEyeM: 0.7,
  mover: {
    // run: upright chase 5.8 m/s, sprint: the all-fours burst 7.2 m/s (GDD §8.1). Walk is a slow,
    // deliberate 1.3 m/s; creep for stalking close.
    speedsMps: { still: 0, creep: 0.8, walk: 1.3, run: 5.8, sprint: 7.2 },
    accelMps2: 9,
    decelMps2: 12,
    turnDegPerS: 260,
    turnAtSpeed: 0.5,
    lookAheadM: 1.2,
    arriveM: 0.5,
    slowRadiusM: 1.5,
    turnInPlaceDeg: 110,
  },
  gentleChaseScale: 0.8,
  wander: { legM: { min: 12, max: 35 }, pauseS: { min: 2, max: 7 }, leashM: 70 },
  lure: {
    chance: 0.35,
    playerWithinM: 45,
    aheadM: 28,
    ambushOffsetM: 6,
    cryEveryS: 7,
    waitS: 45,
    cooldownS: 150,
  },
  investigate: { lingerS: 6, maxS: 30 },
  stalk: { keepM: { min: 12, max: 22 }, chaseWithinM: 8, maxS: 50 },
  chase: { burstS: 4, burstRestS: 5, loseSightS: 3, repathHz: 2, catchM: 1.1 },
  search: {
    radiusM: 14,
    maxSpots: 3,
    checkS: 2.5,
    reachM: 1.5,
    sweepS: 12,
    maxS: 45,
    heardSpotS: 1.5,
  },
  catch: { screamS: 0.9 },
  iron: { brandishM: 2 },
  retreat: { fleeM: 45, awayS: 90 },
  wrongness: { calm: 0.2, stalking: 0.55, hunting: 0.9 },
};
