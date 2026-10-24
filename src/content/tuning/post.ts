/** The game's post-processing look (GDD §13). Tweak live in the `?debug` panel, then copy here. */
export const POST_TUNING = {
  /** AgX exposure, a linear multiplier on scene light before tone mapping. */
  exposure: 1,
  grain: {
    /** Peak noise amplitude in display units: visible, never sandy. */
    intensity: 0.06,
  },
  vignette: {
    strength: 0.55,
    /** Radii in screen heights from the centre: untouched inside, full darkening at the outer. */
    innerRadius: 0.35,
    outerRadius: 0.95,
  },
} as const;
