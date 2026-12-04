/**
 * First-person camera feel (GDD §7.1 camera row). Lengths in m, angles in degrees, times in s.
 * Head-bob follows the footsteps (`PLAYER_TUNING.strideM`): one vertical dip per step, one
 * sideways sway per two steps.
 */
export type CameraTuning = {
  readonly bob: {
    /** Vertical dip at each footfall, at crouch / walk / sprint speed. */
    readonly verticalM: { readonly crouch: number; readonly walk: number; readonly sprint: number };
    /** Sideways sway, at crouch / walk / sprint speed. */
    readonly lateralM: { readonly crouch: number; readonly walk: number; readonly sprint: number };
    /** Roll that follows the sway, at walk / sprint speed. */
    readonly rollDeg: { readonly walk: number; readonly sprint: number };
    /** How fast the bob fades in and out when starting and stopping. */
    readonly fadeS: number;
  };
  readonly landing: {
    /** Dip per m/s of impact speed, capped at `maxDipM`. */
    readonly dipPerMps: number;
    readonly maxDipM: number;
    /** Spring stiffness (rad/s) of the recovery; critically damped. */
    readonly springRadPerS: number;
  };
  /** Eye height blend between standing and crouched. */
  readonly crouchBlendS: number;
  readonly sprintFov: { readonly kickDeg: number; readonly blendS: number };
  readonly lean: {
    readonly angleDeg: number;
    /** The body tips about this height above the feet. */
    readonly pivotM: number;
    readonly blendS: number;
    /** Radius of the head sphere swept sideways to stop leans into walls. */
    readonly headRadiusM: number;
  };
  /** Reduce Motion (GDD §11): no head-bob, and these scales on the rest. */
  readonly reduceMotion: {
    readonly landingScale: number;
    readonly fovKickScale: number;
    /** A story sequence's look turns the view this share of what it would (P18.5). */
    readonly storyLookScale: number;
  };
};

export const CAMERA_TUNING: CameraTuning = {
  bob: {
    verticalM: { crouch: 0.012, walk: 0.022, sprint: 0.05 },
    lateralM: { crouch: 0.01, walk: 0.018, sprint: 0.035 },
    rollDeg: { walk: 0.35, sprint: 0.8 },
    fadeS: 0.12,
  },
  landing: { dipPerMps: 0.018, maxDipM: 0.14, springRadPerS: 14 },
  crouchBlendS: 0.09,
  sprintFov: { kickDeg: 4, blendS: 0.25 },
  // Tipping from near the feet moves the eye ~30 cm at 12°: enough to peek past a corner, and
  // beyond the capsule's 30 cm radius, so the head sweep can actually stop it at walls.
  lean: { angleDeg: 12, pivotM: 0.2, blendS: 0.1, headRadiusM: 0.15 },
  reduceMotion: { landingScale: 0.4, fovKickScale: 0.5, storyLookScale: 0.5 },
};
