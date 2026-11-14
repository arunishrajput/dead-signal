/**
 * The Other Kalaghat (P15.5, GDD §4, §13): the world the broadcast turns the town into. Colours
 * are linear RGB (intensity folded in); the blend runs from 0 (Kalaghat) to 1 (the Other).
 */
export const OTHER_TUNING = {
  /** Seconds into it and back out (linear). */
  inS: 6,
  outS: 8,
  /** The sky: a bruise of dried blood above a smouldering horizon; no stars. */
  sky: {
    zenith: [0.006, 0.001, 0.0012],
    horizon: [0.05, 0.008, 0.006],
    glow: [0.04, 0.006, 0.004],
  },
  /** The fog: a glowing rust murk, a little thicker and lower; the town stands dark against it. */
  fog: { color: [0.045, 0.009, 0.007], hazeAdd: 0, layerAdd: 0.15 },
  /** The key light: cold and weak, as if the moon were somewhere else. */
  key: { tint: [0.55, 0.8, 0.85], scale: 0.55 },
  /** The sky's fill: red above, nearly none from the ground. */
  hemi: { sky: [0.02, 0.004, 0.004], ground: [0.003, 0.001, 0.001] },
  /** The lamps go out across the town as it begins (the Director's lights-out), this far round. */
  lightsOutRadiusM: 600,
} as const;
