/** Player movement and body (GDD §7.1). Speeds in m/s, accelerations in m/s², lengths in m. */
export type PlayerTuning = {
  readonly move: {
    readonly walkMps: number;
    readonly sprintMps: number;
    readonly crouchMps: number;
    /** Ground acceleration toward the wished velocity, and braking when slowing or turning. */
    readonly accelMps2: number;
    readonly decelMps2: number;
    /** Fraction of ground acceleration available in the air (only while steering). */
    readonly airControl: number;
    /** Sprint needs this much forward input (stick or keys), so there's no sideways sprint. */
    readonly sprintMinForward: number;
  };
  /** Step length by gait; speeds in between blend. Footsteps and head-bob count these steps. */
  readonly strideM: { readonly crouch: number; readonly walk: number; readonly sprint: number };
  readonly jump: {
    readonly apexM: number;
    /** Jumping still works this long after walking off a ledge. */
    readonly coyoteS: number;
    /** A jump pressed this long before landing fires on landing. */
    readonly bufferS: number;
  };
  readonly gravityMps2: number;
  readonly maxFallMps: number;
  readonly look: {
    /** Up and down look limit. */
    readonly maxPitchDeg: number;
  };
  readonly stamina: {
    readonly max: number;
    readonly sprintDrainPerS: number;
    readonly regenPerS: number;
    /** Regen starts this long after the last sprint. */
    readonly regenDelayS: number;
    /** Dropping below this exhausts: no sprinting (and loud breathing) until `recoverAt`. */
    readonly exhaustedBelow: number;
    readonly recoverAt: number;
  };
  readonly body: {
    readonly radiusM: number;
    readonly standingHeightM: number;
    readonly crouchHeightM: number;
    readonly standingEyeM: number;
    readonly crouchEyeM: number;
    /** Ledges up to this height are stepped onto without jumping. */
    readonly stepM: number;
    /** Free space needed on top of a step for autostep. */
    readonly stepMinWidthM: number;
    readonly maxSlopeDeg: number;
    /** Snap down to ground this close (walking down stairs and slopes without hopping). */
    readonly snapToGroundM: number;
    /** Rapier's skin: the gap the controller keeps from obstacles. */
    readonly skinM: number;
    readonly massKg: number;
  };
};

export const PLAYER_TUNING: PlayerTuning = {
  move: {
    walkMps: 1.6,
    sprintMps: 5.2,
    crouchMps: 0.9,
    accelMps2: 9,
    decelMps2: 12,
    airControl: 0.25,
    sprintMinForward: 0.5,
  },
  strideM: { crouch: 0.45, walk: 0.7, sprint: 1.55 },
  jump: { apexM: 0.9, coyoteS: 0.1, bufferS: 0.1 },
  gravityMps2: 9.81,
  maxFallMps: 40,
  look: { maxPitchDeg: 85 },
  stamina: {
    max: 100,
    sprintDrainPerS: 14,
    regenPerS: 9,
    regenDelayS: 1.2,
    exhaustedBelow: 10,
    recoverAt: 35,
  },
  body: {
    radiusM: 0.3,
    standingHeightM: 1.75,
    crouchHeightM: 1.15,
    standingEyeM: 1.62,
    crouchEyeM: 1.05,
    stepM: 0.35,
    stepMinWidthM: 0.2,
    maxSlopeDeg: 46,
    snapToGroundM: 0.4,
    skinM: 0.02,
    massKg: 75,
  },
};
