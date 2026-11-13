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

/** A gait row: at this ground speed, the stride's period, its stance share and the step's lift. */
type GaitRow = {
  readonly speedMps: number;
  readonly periodS: number;
  readonly duty: number;
  readonly stepHeightM: number;
};

/** A body posture: the root-relative pelvis, the torso's lean from upright and the neck's. */
type Posture = {
  readonly pelvisM: number;
  /** Pelvis behind (+) the root, m: on all fours the body's middle sits over the root. */
  readonly pelvisBackM: number;
  readonly leanDeg: number;
  readonly neckLeanDeg: number;
};

/**
 * The Pishach's body (P14.4, GDD §8.2, §13): a gaunt, ash-grey humanoid that crouches low, its
 * long arms its front legs at speed, a jutting head, ribs and spine standing out, soot-black hands
 * and feet, wet in the rain. Built procedurally as one skinned mesh (`game/ai/pishach/
 * body-geometry.ts`: the bind pose stands tall facing −Z) and posed every frame by its animator
 * (`body-animator.ts`). Metres, degrees, seconds; colours are sRGB hex.
 */
export type PishachBodyTuning = {
  /** The bind pose's bones (standing tall). */
  readonly skeleton: {
    readonly thighM: number;
    readonly shinM: number;
    /** Ankle above the sole. */
    readonly ankleM: number;
    readonly footM: number;
    /** The hip joints sit this far below the pelvis and this far either side. */
    readonly hipDropM: number;
    readonly hipHalfWidthM: number;
    readonly spineM: number;
    readonly chestM: number;
    /** Chest bone to the neck's base (the ribcage's height). */
    readonly ribcageM: number;
    readonly neckM: number;
    readonly shoulderHalfWidthM: number;
    /** Shoulders below the neck's base. */
    readonly shoulderDropM: number;
    readonly upperArmM: number;
    readonly forearmM: number;
    readonly handM: number;
    /** The jaw's hinge from the head bone (up, forward). */
    readonly jawHinge: { readonly upM: number; readonly forwardM: number };
  };
  /** The mesh's shape (radii). */
  readonly shape: {
    readonly thighR: readonly [number, number];
    readonly shinR: readonly [number, number];
    readonly footR: readonly [number, number];
    readonly upperArmR: readonly [number, number];
    readonly forearmR: readonly [number, number];
    /** Knees, elbows, heels, hips: the knobs of a starved body. */
    readonly knobR: number;
    /** Half-widths and half-depths of the torso's cross-sections. */
    readonly hips: readonly [number, number];
    readonly waist: readonly [number, number];
    readonly ribcage: readonly [number, number];
    readonly shoulders: readonly [number, number];
    readonly neckR: number;
    readonly ribs: number;
    /** How far the ribs stand out (share of the radius) and the spine's knuckles. */
    readonly ribDepth: number;
    readonly spineRidge: number;
    /** The skull's half-extents (side, up, front-back) and the jaw's. */
    readonly skull: readonly [number, number, number];
    readonly jaw: readonly [number, number, number];
    readonly eyeR: number;
    /** Finger length and how far the fingers splay, deg. */
    readonly fingerM: number;
    readonly fingerSplayDeg: number;
  };
  readonly look: {
    readonly skin: number;
    /** Hands, feet and the creases go this soot-black. */
    readonly soot: number;
    readonly ribHighlight: number;
    readonly mouth: number;
    readonly teeth: number;
    readonly eye: number;
    /** Mottling: ± this share of the albedo. */
    readonly mottle: number;
    readonly roughness: number;
    /** How much rain the skin drinks (0 metal … 1 soil) and how much of a film it takes. */
    readonly porosity: number;
    readonly film: number;
    /** Without the weather's uniform. */
    readonly defaultWetness: number;
    /** The eyeshine (the torch's light thrown back): colour, strength, how tightly it faces you. */
    readonly eyeshine: {
      readonly color: number;
      readonly strength: number;
      readonly power: number;
    };
  };
  /** Postures: crouched lope (standing / moving), all fours, the screech, the lunge, the freeze. */
  readonly postures: {
    readonly stand: Posture;
    readonly lope: Posture;
    readonly crawl: Posture;
    readonly screech: Posture;
    readonly lunge: Posture;
    readonly freeze: Posture;
  };
  /** The lope's speed at which the moving posture is fully in (the walk). */
  readonly lopeFullMps: number;
  /** The pelvis bobs this much per step (lope, all fours). */
  readonly bobM: { readonly lope: number; readonly crawl: number };
  readonly gaits: { readonly lope: readonly GaitRow[]; readonly crawl: readonly GaitRow[] };
  readonly stride: {
    readonly stopSpeedMps: number;
    readonly restepM: number;
    readonly maxLeadM: number;
    /** Phases: left leg, right leg, left hand, right hand (a lateral-sequence crawl). */
    readonly offsets: readonly [number, number, number, number];
    /** Homes (lateral, forward) in the root's frame. */
    readonly legSideM: number;
    readonly legForwardM: { readonly lope: number; readonly crawl: number };
    readonly handSideM: number;
    readonly handForwardM: number;
    /** IK never stretches a limb past this share of its length. */
    readonly maxReachShare: number;
  };
  readonly arms: {
    /** Hanging (the lope): wrists this high off the ground at most, swinging ± this, m. */
    readonly dangleWristM: number;
    readonly dangleSwingM: number;
    /** On all fours the wrists ride this high (knuckle-walking). */
    readonly crawlWristM: number;
    /** The screech flings them out and back (side, down, back from the shoulder, m). */
    readonly screech: readonly [number, number, number];
    /** Frozen in the beam they come up to shield the face (across, up, forward from the shoulder, m). */
    readonly shield: readonly [number, number, number];
    /** The lunge reaches this share of the arm toward the look target, splayed apart. */
    readonly lungeReachShare: number;
    readonly lungeSplayM: number;
  };
  readonly head: {
    readonly yawLimitDeg: number;
    readonly pitchUpDeg: number;
    readonly pitchDownDeg: number;
    /** The neck's share of the head's turn. */
    readonly neckShare: number;
    readonly followPerS: number;
    /** The screech throws the head up this much; the freeze turns it away from the light. */
    readonly screechUpDeg: number;
    readonly flinchYawDeg: number;
    readonly flinchDownDeg: number;
  };
  /** The jaw opens this far: the screech, the lunge, a snarl while hunting, frozen agape. */
  readonly jawDeg: {
    readonly screech: number;
    readonly lunge: number;
    readonly snarl: number;
    readonly freeze: number;
  };
  /** Blend rates toward a gait or an action, 1/s. */
  readonly blendPerS: { readonly crawl: number; readonly action: number; readonly freeze: number };
  /** Frozen in the beam: rigid and trembling (the brain's frozen wrongness and no speed). */
  readonly freeze: {
    readonly fromWrongness: number;
    readonly belowMps: number;
    readonly trembleDeg: number;
    readonly trembleHz: number;
  };
  /** The wrong-motion layers (`body/wrong-motion.ts`): twitches of the upper body. */
  readonly wrong: {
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
  /** Frustum culling: a fixed sphere (its poses reach past the bind pose's bounds). */
  readonly bounds: { readonly centerY: number; readonly radiusM: number };
  /** Root jumps beyond this in a frame are teleports: the limbs replant at home. */
  readonly teleportM: number;
};

export const PISHACH_BODY_TUNING: PishachBodyTuning = {
  skeleton: {
    thighM: 0.45,
    shinM: 0.45,
    ankleM: 0.07,
    footM: 0.17,
    hipDropM: 0.04,
    hipHalfWidthM: 0.1,
    spineM: 0.13,
    chestM: 0.19,
    ribcageM: 0.28,
    neckM: 0.12,
    shoulderHalfWidthM: 0.17,
    shoulderDropM: 0.04,
    // Long arms: standing, the fingertips hang past the knees.
    upperArmM: 0.42,
    forearmM: 0.41,
    handM: 0.1,
    jawHinge: { upM: 0.035, forwardM: 0.03 },
  },
  shape: {
    thighR: [0.05, 0.034],
    shinR: [0.036, 0.022],
    footR: [0.028, 0.016],
    upperArmR: [0.038, 0.027],
    forearmR: [0.03, 0.02],
    knobR: 0.038,
    hips: [0.12, 0.085],
    waist: [0.075, 0.06],
    ribcage: [0.15, 0.11],
    shoulders: [0.16, 0.085],
    neckR: 0.036,
    ribs: 7,
    ribDepth: 0.045,
    spineRidge: 0.12,
    skull: [0.07, 0.085, 0.105],
    jaw: [0.05, 0.026, 0.085],
    eyeR: 0.013,
    fingerM: 0.13,
    fingerSplayDeg: 14,
  },
  look: {
    // Dark, cool ash: the warm torch at 2–3 m lifts a mid-grey to bone-white and tans it.
    skin: 0x393b3d,
    soot: 0x121110,
    ribHighlight: 0x5f5a53,
    mouth: 0x2a0d0b,
    teeth: 0xb8ad8a,
    eye: 0xd8d2b0,
    mottle: 0.12,
    roughness: 0.62,
    porosity: 0.35,
    film: 0.9,
    defaultWetness: 0.35,
    eyeshine: { color: 0xffd38a, strength: 0.9, power: 6 },
  },
  postures: {
    stand: { pelvisM: 0.5, pelvisBackM: 0.06, leanDeg: 48, neckLeanDeg: 58 },
    lope: { pelvisM: 0.6, pelvisBackM: 0.04, leanDeg: 58, neckLeanDeg: 66 },
    crawl: { pelvisM: 0.56, pelvisBackM: 0.24, leanDeg: 82, neckLeanDeg: 72 },
    screech: { pelvisM: 0.62, pelvisBackM: 0.08, leanDeg: 30, neckLeanDeg: 52 },
    lunge: { pelvisM: 0.5, pelvisBackM: 0.12, leanDeg: 74, neckLeanDeg: 82 },
    freeze: { pelvisM: 0.5, pelvisBackM: 0.1, leanDeg: 52, neckLeanDeg: 40 },
  },
  lopeFullMps: 1.8,
  bobM: { lope: 0.035, crawl: 0.045 },
  gaits: {
    lope: [
      { speedMps: 0, periodS: 0.95, duty: 0.62, stepHeightM: 0.08 },
      { speedMps: 1.8, periodS: 0.72, duty: 0.56, stepHeightM: 0.12 },
      { speedMps: 3.5, periodS: 0.56, duty: 0.46, stepHeightM: 0.14 },
    ],
    crawl: [
      { speedMps: 0, periodS: 0.85, duty: 0.66, stepHeightM: 0.08 },
      // Quick, short strides at speed: limbs ~0.85 m long can't reach farther (stance ≈ 0.55 m).
      { speedMps: 2, periodS: 0.5, duty: 0.55, stepHeightM: 0.12 },
      { speedMps: 5.2, periodS: 0.3, duty: 0.35, stepHeightM: 0.15 },
      { speedMps: 6.4, periodS: 0.27, duty: 0.32, stepHeightM: 0.17 },
    ],
  },
  stride: {
    stopSpeedMps: 0.15,
    restepM: 0.22,
    maxLeadM: 0.9,
    offsets: [0, 0.5, 0.25, 0.75],
    legSideM: 0.16,
    legForwardM: { lope: 0.02, crawl: -0.18 },
    handSideM: 0.2,
    handForwardM: 0.32,
    maxReachShare: 0.98,
  },
  arms: {
    dangleWristM: 0.16,
    dangleSwingM: 0.16,
    crawlWristM: 0.09,
    screech: [0.5, 0.18, 0.28],
    shield: [0.12, 0.08, -0.36],
    lungeReachShare: 0.95,
    lungeSplayM: 0.14,
  },
  head: {
    yawLimitDeg: 75,
    pitchUpDeg: 65,
    pitchDownDeg: 50,
    neckShare: 0.35,
    followPerS: 9,
    screechUpDeg: 28,
    flinchYawDeg: 22,
    flinchDownDeg: 14,
  },
  jawDeg: { screech: 48, lunge: 32, snarl: 8, freeze: 18 },
  blendPerS: { crawl: 5, action: 7, freeze: 10 },
  freeze: { fromWrongness: 0.9, belowMps: 0.3, trembleDeg: 2.2, trembleHz: 17 },
  wrong: {
    // No stutters (the Chudail's tell); twitches of the head, neck and arms.
    stutter: { meanGapS: 1e6, minGapS: 1e6, holdS: { min: 0, max: 0 } },
    twitch: {
      meanGapS: 1.6,
      minGapS: 0.4,
      maxDeg: 18,
      decayS: 0.12,
      bones: ['head', 'neck', 'upperArm.L', 'upperArm.R', 'chest'],
    },
    cadenceJitter: 0.18,
  },
  bounds: { centerY: 0.5, radiusM: 1.5 },
  teleportM: 1.5,
};

/**
 * The Pishach's sounds (P14.4): CC0 recordings through the asset pipeline (`assets/manifest.json`,
 * credited there), played with `sound:requested` by each body (`game/ai/pishach/voice.ts`).
 */
export type PishachSoundTuning = {
  /** The alpha's screech (it holds the front of the ring to draw the light). */
  readonly screech: readonly string[];
  /** Snarls: at a strike, and now and then while it watches the player close. */
  readonly snarls: readonly string[];
  /** The blow landing (a wound or the kill). */
  readonly hit: readonly string[];
  /** It snarls while the player is within this, m (its look target)… */
  readonly snarlWithinM: number;
  /** …once per this span, s (a fresh draw each time, so a pack doesn't snarl together). */
  readonly snarlEveryS: Span;
  readonly gain: { readonly screech: number; readonly snarl: number; readonly hit: number };
  /** The voice comes from its head, this high above its feet, m. */
  readonly mouthM: number;
};

export const PISHACH_SOUNDS: PishachSoundTuning = {
  screech: ['sfx/pishach-screech-01'],
  snarls: ['sfx/pishach-snarl-01', 'sfx/pishach-snarl-02', 'sfx/pishach-snarl-03'],
  hit: ['sfx/pishach-hit-01'],
  snarlWithinM: 9,
  snarlEveryS: { min: 6, max: 14 },
  gain: { screech: 1, snarl: 0.75, hit: 1 },
  mouthM: 0.8,
};
