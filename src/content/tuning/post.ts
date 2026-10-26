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
    rain: 0.012,
    layerScatter: 0.6,
    /** Under a shelter the medium thins to this share, over this many seconds. */
    indoor: 0.12,
    indoorFadeS: 0.6,
    /** The torch: its beam, not its spill (× 1/spillScale of the light's cone). */
    torch: { intensity: 0.7 },
    /** The lamps: wide and dim, a little more so their cones read in the rain. */
    lamps: { intensity: 2 },
  },
} as const;
