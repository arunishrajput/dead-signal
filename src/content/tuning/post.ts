/** The game's post-processing look (GDD §13). Tweak live in the `?debug` panel, then copy here. */
export const POST_TUNING = {
  /** AgX exposure, a linear multiplier on scene light before tone mapping. */
  exposure: 1,
  grain: {
    /** Peak noise amplitude in display units: visible, never sandy. */
    intensity: 0.06,
  },
  /**
   * Screen-space AO (P8.1, `engine/render/post/ao.ts`), High and Ultra; resolution and samples per
   * tier are `QualitySettings.post.ao` (PRD §6.1).
   */
  ao: {
    radiusM: 1.2,
    intensity: 3,
    bias: 0.05,
    strength: 1,
    /** Gone by the time the haze and the dark would hide it anyway. */
    fadeStartM: 25,
    fadeEndM: 45,
    blurSharpness: 2,
  },
  /**
   * Bloom (P8.1, `engine/render/post/bloom.ts`), Medium and up: lamps' glass, fireflies, a flash on
   * the wet road. The threshold is a luminance as displayed (after exposure).
   */
  bloom: {
    strength: 0.9,
    radius: 0.5,
    threshold: 0.8,
    knee: 0.4,
    resolution: 0.5,
  },
  /**
   * The colour grade (P8.1b, `engine/render/post/grade.ts`, every tier), in display space: GDD §13's
   * desaturated monsoon greens and slate, the sodium and torch ambers spared, cool shadows, a
   * gentle S-curve that keeps black black.
   */
  grade: {
    saturation: 0.78,
    warmKeep: 0.85,
    shadowTint: [0.95, 1, 1.05],
    highlightTint: [1.03, 1, 0.95],
    contrast: 1.06,
    pivot: 0.4,
  },
  /**
   * Lens (P8.1b/P8.2, `engine/render/post/lens.ts`): barrel distortion; chromatic split on High+;
   * radio static at full strength (`vhs`, every tier).
   */
  lens: {
    distortion: 0.035,
    chromaticPx: 1.6,
    vhs: {
      lines: 240,
      jitter: 0.01,
      tearHeight: 0.05,
      tearSpeed: 0.18,
      tearShift: 0.05,
      bleedPx: 4,
      snow: 0.35,
      scanlines: 0.25,
    },
  },
  /**
   * The fear-reactive screen (P8.2, `game/render/screen-fx.ts`), GDD §7.8: a placeholder fear 0–1
   * sets the heart rate; effects start at `effectsFromBpm`, the chromatic fringe later.
   */
  fear: {
    bpm: { rest: 60, max: 180 },
    effectsFromBpm: 100,
    fringeFromBpm: 130,
    /** The fear eases toward its target with this time constant, s. */
    smoothingS: 0.6,
    /** A hiding place's dark (P14.7) eases in and out this fast, s. */
    shadeSmoothingS: 0.35,
    /** One beat: the lub at 0, the dub at `dubAt` of the beat, `dubGain` as strong; width of each. */
    pulse: { width: 0.05, dubAt: 0.28, dubGain: 0.6 },
    /**
     * At full dread: the vignette's darkening goes `strength` of the way to black and its radii
     * shrink to `radiusScale`, each beat closing it `pulse` more.
     */
    vignette: { strength: 0.45, radiusScale: 0.6, pulse: 0.15 },
    /** The colour drained at full dread. */
    desaturate: 0.6,
    /** The fringe at full fear, pixels added at the corners (High+): steady, and on each beat. */
    chromaticPx: { base: 1.5, pulse: 3.5 },
    /** Radio static eases this fast, s; photosensitivity mode keeps this share of its snow. */
    staticSmoothingS: 0.12,
    gentleSnow: 0.35,
    /** Other Kalaghat (a stub until P17): an orange multiply and haze, with some static. */
    other: {
      smoothingS: 1.5,
      tint: [1.12, 0.88, 0.72],
      // Small: since P15.5 the Other Kalaghat's sky, fog and light carry its colour; a big lift
      // raised every black to red and flattened the town.
      lift: [0.012, 0.004, 0],
      static: 0.3,
    },
  },
  /** Camera motion blur (P8.1b, `engine/render/post/motion-blur.ts`): Ultra, a player setting. */
  motionBlur: {
    shutter: 0.5,
    samples: 8,
    maxLength: 0.04,
  },
  vignette: {
    strength: 0.55,
    /** Radii in screen heights from the centre: untouched inside, full darkening at the outer. */
    innerRadius: 0.35,
    outerRadius: 0.95,
  },
  /**
   * Volumetric light (P7.3, `engine/render/post/volumetric.ts`): the torch and the lamps in the
   * fog. Steps and resolution per tier are `QualitySettings.volumetricFog` (PRD §6.1).
   */
  volumetric: {
    /** The torch and the largest lamp pool (Ultra: 8). */
    maxLights: 9,
    maxDistanceM: 60,
    /** Henyey–Greenstein g: a little forward scattering (a lamp glares a bit looking into it). */
    anisotropy: 0.35,
    intensity: 0.35,
    nearM: 1,
    /** Low has no volumetric steps: this many samples a light, inline at full resolution. */
    inlineSamples: 3,
    /**
     * The medium from the weather, per metre: the haze's density × `hazeScatter`, the rain × `rain`
     * (falling drops scatter too), the fog's ground layer × `layerScatter`.
     */
    hazeScatter: 2,
    /** P8.6: 0.012 made the torch's beam a solid bar in a storm. */
    rain: 0.007,
    layerScatter: 0.6,
    /** Under a shelter the medium thins to this share, over this many seconds. */
    indoor: 0.12,
    indoorFadeS: 0.6,
    /** The torch: its beam, not its spill (× 1/spillScale of the light's cone). */
    torch: { intensity: 0.5 },
    /** The lamps: wide and dim, a little more so their cones read in the rain. */
    lamps: {
      intensity: 2,
      /** Half the torch's samples: their cones are wide and soft (P8.7: 2.25 → see PERF_LOG). */
      samples: 0.5,
    },
  },
} as const;
