/**
 * The Chudail's body and its procedural animation (GDD §8.1, P13.5): every number the body's
 * animation system (`game/ai/body/`) uses. Lengths in metres, angles in degrees, times in seconds.
 * Starting values tuned from the `?level=creature` showcase; she moves *almost* right.
 */

/** One row of a gait table: at `speedMps`, a full cycle (two steps) takes `periodS`. */
export type GaitPoint = {
  readonly speedMps: number;
  readonly periodS: number;
  /** The share of the cycle a foot is planted (below 0.5 there's a flight phase). */
  readonly duty: number;
  /** How high a swinging foot lifts at mid-swing. */
  readonly stepHeightM: number;
};

export type LimbBones = {
  /** Root, middle and end joints of the two-bone chain (thigh/calf/foot, upperarm/lowerarm/hand). */
  readonly upper: string;
  readonly lower: string;
  readonly end: string;
};

export type ChudailBodyTuning = {
  readonly model: {
    readonly assetId: 'mdl/chudail-01';
    /** The model faces +Z; the creature's yaw 0 faces −Z: this is added to the yaw. */
    readonly yawOffsetDeg: number;
  };
  readonly bones: {
    readonly pelvis: string;
    readonly spine: readonly string[];
    readonly neck: string;
    readonly head: string;
    readonly legL: LimbBones & { readonly toe: string };
    readonly legR: LimbBones & { readonly toe: string };
    readonly armL: LimbBones & { readonly clavicle: string };
    readonly armR: LimbBones & { readonly clavicle: string };
  };
  readonly gait: {
    /** Upright, by speed (creep, walk, run, sprint). */
    readonly upright: readonly GaitPoint[];
    /** On all fours (a trot: each hand with the opposite foot). */
    readonly crawl: readonly GaitPoint[];
    /** Below this she's standing: feet only step to catch up with a turn. */
    readonly stopSpeedMps: number;
    /** Standing, a foot farther than this from its home re-steps. */
    readonly restepM: number;
    /** Upright ↔ crawl blend time. */
    readonly blendS: number;
    /** A landing is predicted at most this far ahead of its home (keeps it within reach). */
    readonly maxLeadM: number;
  };
  readonly legs: {
    /** A foot's home beside the hips (lateral) and ahead of them (forward), upright. */
    readonly homeLateralM: number;
    readonly homeForwardM: number;
    /** Ankle joint above the ground contact. */
    readonly ankleHeightM: number;
    /** The IK reaches at most this share of the leg's length (never locks straight). */
    readonly reachShare: number;
  };
  readonly hips: {
    /** Always a little crouched (knees soft), and more as the speed rises to `runSpeedMps`. */
    readonly crouchM: number;
    readonly runCrouchM: number;
    readonly runSpeedMps: number;
    /** How fast the hips rise back once the feet allow (they drop at once). */
    readonly riseMps: number;
    /** Side-to-side sway over the planted foot. */
    readonly swayM: number;
    /** Forward lean at run speed, spread over the spine. */
    readonly leanDeg: number;
  };
  readonly crawl: {
    readonly legLateralM: number;
    readonly legForwardM: number;
    /** A hand's home: out from its shoulder and ahead of it (the shoulders as posed). */
    readonly handOutM: number;
    readonly handAheadM: number;
    /** Wrist joint above the ground contact. */
    readonly wristHeightM: number;
    /** The torso pitched forward (pelvis + spine), and the hips this much lower. */
    readonly spinePitchDeg: number;
    readonly pelvisDropM: number;
    /** Arms' IK pole: elbows out and back, spider-like. */
    readonly elbowOut: number;
  };
  readonly arms: {
    /** Limp: hanging this far down from the T-pose, swinging against the legs. */
    readonly hangDeg: number;
    readonly swingDeg: number;
    readonly elbowBendDeg: number;
    /** Hands a little forward of the hips (she reaches without meaning to). */
    readonly forwardDeg: number;
  };
  readonly head: {
    readonly yawLimitDeg: number;
    readonly pitchUpDeg: number;
    readonly pitchDownDeg: number;
    /** When she's at her wrongest the head may go this far (that's the point). */
    readonly wrongYawDeg: number;
    readonly wrongPitchDeg: number;
    /** The neck's share of the turn; the head takes the rest. */
    readonly neckShare: number;
    /** Smooth follow rate (1/s) while calm. */
    readonly followPerS: number;
    /** Above this wrongness the head holds, then snaps once it's this far off. */
    readonly snapFrom: number;
    readonly snapErrorDeg: number;
    /** On all fours the head pitches up this much to look ahead. */
    readonly crawlUpDeg: number;
  };
  /** The brain's actions (`CreatureAction`), blended in over `blendS`. */
  readonly actions: {
    readonly blendS: number;
    /** Reach: the right arm stretches toward the look target (or ahead), this share of its length. */
    readonly reachShare: number;
    /** Scream: the head thrown back, the arms out from the sides. */
    readonly screamHeadUpDeg: number;
    readonly screamArmsOutDeg: number;
    /** Peek: the torso leans sideways (round a trunk). */
    readonly peekLeanDeg: number;
    /** Search: the head sweeps side to side. */
    readonly searchYawDeg: number;
    readonly searchHz: number;
  };
  readonly wrong: {
    readonly stutter: {
      /** Mean gap between stutters at wrongness 1 (scaled 1/wrongness; none at 0). */
      readonly meanGapS: number;
      readonly minGapS: number;
      readonly holdS: { readonly min: number; readonly max: number };
    };
    readonly twitch: {
      readonly meanGapS: number;
      readonly minGapS: number;
      readonly maxDeg: number;
      readonly decayS: number;
      /** Only the upper body twitches (planted feet stay planted). */
      readonly bones: readonly string[];
    };
    /** Each cycle's cadence varies by up to ± this share × wrongness. */
    readonly cadenceJitter: number;
  };
  /**
   * Her materials (TSL): the model's vertex colours, with a cloth share per vertex (0 skin,
   * 0.35 hair, 1 cloth) that sets roughness and how the rain soaks in (GDD §6.3: wet cloth).
   */
  readonly material: {
    readonly skinRoughness: number;
    readonly clothRoughness: number;
    /** Porosity (Lagarde: how much water darkens it) of skin and of cloth. */
    readonly skinPorosity: number;
    readonly clothPorosity: number;
    /** Water film reach on soaked cloth (a sheen, not a mirror). */
    readonly clothFilm: number;
    /** Wetness where no weather is given (test levels). */
    readonly defaultWetness: number;
  };
  /** Bounding sphere for culling (her poses reach beyond the bind pose's), model space. */
  readonly bounds: { readonly centerY: number; readonly radiusM: number };
  /** Feet turned 180° at the ankle (GDD §8.1: her tell). Off only to compare screenshots. */
  readonly backwardFeet: boolean;
  readonly stats: {
    /** `plantedDriftM` is the max over this window. */
    readonly driftWindowS: number;
  };
};

const ARM_TWITCH = ['Head', 'neck_01', 'spine_03', 'clavicle_l', 'clavicle_r'] as const;

export const CHUDAIL_BODY_TUNING: ChudailBodyTuning = {
  model: { assetId: 'mdl/chudail-01', yawOffsetDeg: 180 },
  bones: {
    pelvis: 'pelvis',
    spine: ['spine_01', 'spine_02', 'spine_03'],
    neck: 'neck_01',
    head: 'Head',
    legL: { upper: 'thigh_l', lower: 'calf_l', end: 'foot_l', toe: 'ball_l' },
    legR: { upper: 'thigh_r', lower: 'calf_r', end: 'foot_r', toe: 'ball_r' },
    armL: { clavicle: 'clavicle_l', upper: 'upperarm_l', lower: 'lowerarm_l', end: 'hand_l' },
    armR: { clavicle: 'clavicle_r', upper: 'upperarm_r', lower: 'lowerarm_r', end: 'hand_r' },
  },
  gait: {
    // Stance excursion = speed × period × duty must stay within the legs' reach (0.92 m legs;
    // the hips drop to make room): creep 0.62 m, walk 0.78 m, run 0.79 m, sprint 0.8 m.
    upright: [
      { speedMps: 0.8, periodS: 1.2, duty: 0.65, stepHeightM: 0.07 },
      { speedMps: 1.3, periodS: 1.0, duty: 0.6, stepHeightM: 0.09 },
      { speedMps: 5.8, periodS: 0.62, duty: 0.22, stepHeightM: 0.22 },
      { speedMps: 7.2, periodS: 0.56, duty: 0.2, stepHeightM: 0.25 },
    ],
    crawl: [
      { speedMps: 1.3, periodS: 0.8, duty: 0.55, stepHeightM: 0.08 },
      { speedMps: 7.2, periodS: 0.34, duty: 0.26, stepHeightM: 0.14 },
    ],
    stopSpeedMps: 0.05,
    restepM: 0.1,
    blendS: 0.3,
    maxLeadM: 0.55,
  },
  legs: { homeLateralM: 0.11, homeForwardM: 0.02, ankleHeightM: 0.075, reachShare: 0.97 },
  hips: {
    crouchM: 0.035,
    runCrouchM: 0.1,
    runSpeedMps: 5.8,
    riseMps: 0.9,
    swayM: 0.025,
    leanDeg: 14,
  },
  crawl: {
    legLateralM: 0.17,
    legForwardM: -0.1,
    handOutM: 0.05,
    handAheadM: 0.02,
    wristHeightM: 0.03,
    spinePitchDeg: 105,
    pelvisDropM: 0.2,
    elbowOut: 0.8,
  },
  arms: { hangDeg: 78, swingDeg: 9, elbowBendDeg: 14, forwardDeg: 8 },
  head: {
    yawLimitDeg: 75,
    pitchUpDeg: 35,
    pitchDownDeg: 45,
    wrongYawDeg: 165,
    wrongPitchDeg: 70,
    neckShare: 0.35,
    followPerS: 7,
    snapFrom: 0.6,
    snapErrorDeg: 25,
    crawlUpDeg: 100,
  },
  actions: {
    blendS: 0.25,
    reachShare: 0.95,
    screamHeadUpDeg: 28,
    screamArmsOutDeg: 30,
    peekLeanDeg: 20,
    searchYawDeg: 55,
    searchHz: 0.35,
  },
  wrong: {
    stutter: { meanGapS: 2.2, minGapS: 0.6, holdS: { min: 0.07, max: 0.22 } },
    twitch: { meanGapS: 1.4, minGapS: 0.3, maxDeg: 24, decayS: 0.22, bones: ARM_TWITCH },
    cadenceJitter: 0.18,
  },
  material: {
    skinRoughness: 0.6,
    clothRoughness: 0.9,
    skinPorosity: 0.12,
    clothPorosity: 0.85,
    clothFilm: 0.55,
    defaultWetness: 0.35,
  },
  bounds: { centerY: 0.9, radiusM: 1.6 },
  backwardFeet: true,
  stats: { driftWindowS: 4 },
};
