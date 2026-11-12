import type { CreatureKindTuning } from './kind';

/** A range of seconds or metres a value is picked from. */
type Span = { readonly min: number; readonly max: number };

/**
 * The Pishach, GDD §8.2: the pack. Poor sight, excellent hearing, scent tracking; light-averse.
 * Alpha-led encirclement: two flank wide, one holds in front and screeches to draw the light, one
 * closes from behind. The focus beam freezes one for 3 s, fire makes them flee, salt stops them,
 * ordinary light slows them by 20 %. Their blow wounds; a second while wounded kills (§7.7).
 * Angles are in degrees, distances in metres, times in seconds of sim time.
 */
export type PishachTuning = CreatureKindTuning & {
  /** Game hours they're abroad (night): from `fromHour` through midnight to `untilHour`. */
  readonly activeHours: { readonly fromHour: number; readonly untilHour: number };
  /** A pack of `min`–`max`, one of them the alpha. */
  readonly pack: {
    readonly min: number;
    readonly max: number;
    /** `spawnPack` scatters the members this far round the alpha's point. */
    readonly spawnSpreadM: number;
    /** A Pishach spawned on its own joins the nearest pack within this (with room), else starts one. */
    readonly joinRadiusM: number;
    /** A member whose brain hasn't ticked for this long was despawned: it leaves the pack. */
    readonly staleS: number;
  };
  /** They follow the player's path from the last this many seconds (GDD: 30 s). */
  readonly scentS: number;
  /** The focus beam freezes one for this long, s (GDD: 3 s). */
  readonly beamFreezeS: number;
  /** Fire makes them flee within this, m (GDD: 4–6 m; a lit diya's circle is 6 m). */
  readonly fireFleeM: number;
  /** Ordinary light only slows them: speeds × this (GDD: −20 %). */
  readonly litSpeedScale: number;
  /** A hit within this reach wounds (a second kills, GDD §7.7), m. */
  readonly hitM: number;
  /** The scent trail (`engine/ai/scent.ts`, `AI_TUNING.scent`'s rate and length). */
  readonly scent: {
    /** A member picks the trail up within this of it, m. */
    readonly pickupM: number;
    /** A trail point this fresh within `contactM` is the player themselves: the pack has them. */
    readonly contactM: number;
    readonly freshS: number;
    /** A trail younger than this is hot: they run it. */
    readonly hotS: number;
    /** A trail point within this is reached: on to the next one, m. */
    readonly reachedM: number;
  };
  /** The pack's shared knowledge of the player. */
  readonly contact: {
    /** Contact (seen, alerted, or scented close) lasts this long without a new one. */
    readonly holdS: number;
    /** A heard or told place younger than this is worth going to look at. */
    readonly investigateS: number;
  };
  /** The ring round the player (GDD: alpha-led encirclement). */
  readonly ring: {
    readonly startM: number;
    readonly minM: number;
    /** From `startM` to `minM` over this long. */
    readonly tightenS: number;
    /** A strike (hit or miss) loosens the ring by this, m (hit-and-run). */
    readonly loosenM: number;
    /** The front of the ring turns toward the player's facing at most this fast (deg/s). */
    readonly turnDegPerS: number;
    /**
     * Slot bearings round the player for a ring of n (index n − 1), relative to its front:
     * slot 0 is the front hold (the alpha), then the wide flanks, then the rear.
     */
    readonly slotsDeg: readonly (readonly number[])[];
    /** A new assignment must save this much total turning to replace the current one (deg). */
    readonly assignHysteresisDeg: number;
    /** At its slot within this, m. */
    readonly arriveM: number;
    /** Re-path when the slot moved this far from the path's end, m, or every `repathS`. */
    readonly repathM: number;
    readonly repathS: number;
    /** A slot inside a ward (a diya's fire) moves out this much per step, up to `wardSteps`. */
    readonly wardPushM: number;
    readonly wardSteps: number;
    /** Run to the slot from beyond this, m; walk nearer. */
    readonly runBeyondM: number;
  };
  /** Who strikes and how (GDD: one closes from behind). */
  readonly strike: {
    /** The ring holds this long before the first strike. */
    readonly afterRingS: number;
    /** Between one strike's end and the next grant. */
    readonly cooldownS: Span;
    /** Only a member at least this far off the player's view strikes (deg from their facing). */
    readonly outsideViewDeg: number;
    /** …and within the ring's radius plus this of the player, m. */
    readonly fromExtraM: number;
    /** A strike gives up after this long. */
    readonly maxS: number;
    /** The lunge (the body's reach) starts within this, m. */
    readonly lungeM: number;
    readonly repathHz: number;
    /** A lone member (no flankers left) strikes even in view, after the ring held this long. */
    readonly loneAfterS: number;
  };
  /** Hit-and-run: back off to the ring after a strike. */
  readonly regroup: { readonly maxS: number };
  /** The focus beam (GDD §8.2: freezes one for 3 s). */
  readonly beam: {
    /** After a freeze, the beam can't freeze it again for this long (it can't be pinned forever). */
    readonly immuneS: number;
    /** Its body's half-width for the beam's cone, m. */
    readonly bodyRadiusM: number;
    /** The freeze reaches this far (within the focus beam's own range), m. */
    readonly reachM: number;
    /**
     * A clear line: it saw the player within this (perception's line of sight), or it's within
     * `trustM` (open ground near; `CreatureWorld` has no ray of its own).
     */
    readonly sightGraceS: number;
    readonly trustM: number;
  };
  /** A lamp-lit player (no torch) slows the one that sees them from this light level. */
  readonly lampLit01: number;
  /** Fleeing fire (a diya's circle): out to a point this far, tried in `directions` directions. */
  readonly flee: { readonly distM: number; readonly maxS: number; readonly directions: number };
  /** Prowling without a trail: legs about the night, leashed toward the player. */
  readonly roam: { readonly legM: Span; readonly pauseS: Span; readonly leashM: number };
  /** Members trail the alpha while prowling: (side, back) offsets from it, m. */
  readonly follow: {
    readonly offsets: readonly { readonly side: number; readonly back: number }[];
    readonly runBeyondM: number;
    readonly replanS: number;
  };
  /** The alpha's screech (GDD: holds in front and screeches to draw your light). */
  readonly screech: { readonly everyS: Span; readonly holdS: number };
  readonly retreat: { readonly fleeM: number; readonly maxS: number };
  /** The body's tremble and twitch (`CreatureSim.wrongness`): calm, hunting, frozen in the beam. */
  readonly wrongness: { readonly calm: number; readonly hunting: number; readonly frozen: number };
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
  pack: { min: 3, max: 5, spawnSpreadM: 3, joinRadiusM: 20, staleS: 1.5 },
  scentS: 30,
  beamFreezeS: 3,
  fireFleeM: 5,
  litSpeedScale: 0.8,
  hitM: 1.2,
  // Within 10 m the scent is the player (their breath, their sweat); a pack that has picked up a
  // trail runs it while it's under 8 s old (the player walks ~1.6 m/s: 13 m behind them).
  scent: { pickupM: 25, contactM: 10, freshS: 3, hotS: 8, reachedM: 2 },
  contact: { holdS: 6, investigateS: 10 },
  ring: {
    // Starts just outside their dark sight (10 m) and tightens to lunge range in 20 s.
    startM: 9,
    minM: 4,
    tightenS: 20,
    loosenM: 2.5,
    turnDegPerS: 25,
    // GDD: one holds in front, two flank wide, one closes from behind (a fifth closes the rear).
    slotsDeg: [[0], [0, 180], [0, 120, -120], [0, 100, -100, 180], [0, 85, -85, 155, -155]],
    assignHysteresisDeg: 30,
    arriveM: 1,
    repathM: 1.2,
    repathS: 1,
    wardPushM: 1,
    wardSteps: 8,
    runBeyondM: 6,
  },
  strike: {
    afterRingS: 3,
    cooldownS: { min: 4, max: 7 },
    // The player's view is ~70° either side of where they face (a 16:9 view at 75° vertical).
    outsideViewDeg: 70,
    fromExtraM: 3,
    maxS: 3.5,
    lungeM: 2.5,
    repathHz: 4,
    loneAfterS: 6,
  },
  regroup: { maxS: 3 },
  beam: { immuneS: 2, bodyRadiusM: 0.4, reachM: 20, sightGraceS: 0.35, trustM: 8 },
  lampLit01: 0.5,
  flee: { distM: 9, maxS: 4, directions: 12 },
  roam: { legM: { min: 8, max: 18 }, pauseS: { min: 2, max: 5 }, leashM: 45 },
  follow: {
    offsets: [
      { side: -1.8, back: 2 },
      { side: 1.8, back: 2 },
      { side: -1.2, back: 4.2 },
      { side: 1.2, back: 4.2 },
      { side: 0, back: 6 },
    ],
    runBeyondM: 6,
    replanS: 0.8,
  },
  screech: { everyS: { min: 5, max: 8 }, holdS: 1.4 },
  retreat: { fleeM: 40, maxS: 12 },
  wrongness: { calm: 0.15, hunting: 0.35, frozen: 1 },
};

/**
 * Where packs may be met (GDD §8.2: Kaal Ghat, the riverbank, the PHC morgue, low forest by the
 * river), for the Director's spawn rules: centres on the world's plan (`content/world/layout.ts`,
 * x east, z north from the chowk) and radii, m.
 */
export const PISHACH_ZONES: readonly {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
}[] = [
  { id: 'kaal-ghat', x: 460, z: -360, radiusM: 60 },
  // The Syahi Gad's banks, upstream of the ghat to below the iron bridge.
  { id: 'riverbank-north', x: 600, z: 20, radiusM: 80 },
  { id: 'riverbank-mid', x: 470, z: -130, radiusM: 70 },
  { id: 'riverbank-bridge', x: 380, z: -250, radiusM: 60 },
  { id: 'phc-morgue', x: -420, z: 150, radiusM: 50 },
  // Low forest along the river below the ghat, toward the gorge.
  { id: 'river-forest-south', x: 450, z: -540, radiusM: 90 },
  { id: 'river-forest-gorge', x: 500, z: -740, radiusM: 90 },
];

/** Packs are abroad from Night 2 (GDD §8.2). */
export const PISHACH_FROM_NIGHT = 2;
