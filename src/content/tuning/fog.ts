/**
 * Fog (P7.2, `engine/render/tsl/fog.ts`, GDD §13): the haze and the ground layer's densities come
 * from the weather (`content/tuning/weather.ts`); its colour from the time of day
 * (`ATMOSPHERE_KEYS[].fog`). These shape it. Lengths in metres.
 */
export const FOG_TUNING = {
  /** The haze fills this much air above the eye: looking up (a ridge, the sky) you see out of it. */
  hazeTopM: 60,
  /** Kalaghat's valley floor, where the ground layer is densest (the river at the bridge: −11 m). */
  baseY: -15,
  /** The ground layer comes in patches: noise this strong (0–1), this big, read this far out. */
  breakup: 0.6,
  breakupScaleM: 70,
  breakupReachM: 150,
  /** The patches drift downwind at this × the wind's strength, m/s. */
  driftMps: 6,
  /** Under thick cloud the fog takes less light: its colour × mix(`cloudDim`, 1, weather light). */
  cloudDim: 0.55,
} as const;
