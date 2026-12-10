/**
 * Time-of-day look (GDD §6.3, §13): colours and intensities keyed by the sun's elevation, and the
 * moon. Colours are sRGB hex; each is paired with an intensity (linear multiplier). The game
 * interpolates between keys in linear light. Nights are truly dark but silhouettes stay readable
 * against the skyglow; exposure is fixed per time band (it follows the sun, never the picture).
 * Tweak live with `?debug` (Time and Sky folders), then copy here.
 */

/** A colour and its intensity. */
export type Tint = readonly [hex: string, intensity: number];

export type AtmosphereKey = {
  /** Sun elevation, degrees. Keys ascend. */
  readonly elevDeg: number;
  /**
   * Preetham daylight sky scale (0 at night; the model itself goes black ~2° below the horizon);
   * ½ suits its ×0.04 output at exposure 1.
   */
  readonly day: number;
  /** The night/twilight gradient, the horizon glow toward the set sun, and star visibility. */
  readonly zenith: Tint;
  readonly horizon: Tint;
  readonly glow: Tint;
  readonly stars: number;
  /** Cloud shadow side (their lit side comes from the sun or the moon). */
  readonly cloudAmbient: Tint;
  /** Direct sunlight. */
  readonly sun: Tint;
  /**
   * Hemisphere fill: from the sky above, from the ground below. By day the sky itself lights
   * through the environment (P6.4), so the fill is mostly ground bounce; at night (a nearly black
   * sky view) it is the skyglow the game needs.
   */
  readonly hemiSky: Tint;
  readonly hemiGround: Tint;
  /** Distance fog colour (the far terrain fades into it). */
  readonly fog: Tint;
  /** Fixed exposure for this band (AgX input multiplier). */
  readonly exposure: number;
};

export const ATMOSPHERE_KEYS: readonly AtmosphereKey[] = [
  {
    elevDeg: -90,
    day: 0,
    zenith: ['#05070d', 1],
    horizon: ['#121925', 1],
    glow: ['#000000', 0],
    stars: 1,
    cloudAmbient: ['#0a0c11', 1],
    sun: ['#000000', 0],
    hemiSky: ['#3a4766', 0.18],
    hemiGround: ['#141412', 0.18],
    fog: ['#121925', 1],
    exposure: 1.6,
  },
  {
    elevDeg: -18,
    day: 0,
    zenith: ['#05070d', 1],
    horizon: ['#121925', 1],
    glow: ['#000000', 0],
    stars: 1,
    cloudAmbient: ['#0a0c11', 1],
    sun: ['#000000', 0],
    hemiSky: ['#3a4766', 0.18],
    hemiGround: ['#141412', 0.18],
    fog: ['#121925', 1],
    exposure: 1.6,
  },
  {
    elevDeg: -12,
    day: 0,
    zenith: ['#0a1226', 1],
    horizon: ['#222c44', 1],
    glow: ['#2a1c24', 1],
    stars: 0.7,
    cloudAmbient: ['#141822', 1],
    sun: ['#000000', 0],
    hemiSky: ['#44527a', 0.3],
    hemiGround: ['#181614', 0.3],
    fog: ['#1e2638', 1],
    exposure: 1.5,
  },
  {
    elevDeg: -8,
    day: 0,
    zenith: ['#122046', 1],
    horizon: ['#46465e', 1],
    glow: ['#6a3a30', 1],
    stars: 0.25,
    cloudAmbient: ['#282836', 1],
    sun: ['#000000', 0],
    hemiSky: ['#56669a', 0.5],
    hemiGround: ['#201c18', 0.5],
    fog: ['#3a3e52', 1],
    exposure: 1.35,
  },
  {
    elevDeg: -4,
    day: 0,
    zenith: ['#1c3264', 1],
    horizon: ['#806670', 1],
    glow: ['#c0603a', 1.4],
    stars: 0,
    cloudAmbient: ['#4a4252', 1],
    sun: ['#000000', 0],
    hemiSky: ['#6a7aaa', 0.75],
    hemiGround: ['#2a2420', 0.75],
    fog: ['#5e5a68', 1],
    exposure: 1.2,
  },
  {
    elevDeg: -1,
    day: 0.5,
    zenith: ['#284878', 0.6],
    horizon: ['#b8846c', 0.6],
    glow: ['#ff7a40', 1.6],
    stars: 0,
    cloudAmbient: ['#6a5a62', 1],
    sun: ['#ff7a40', 0],
    hemiSky: ['#7a88b4', 0.9],
    hemiGround: ['#30281f', 0.9],
    fog: ['#8a7a7a', 1],
    exposure: 1.1,
  },
  {
    elevDeg: 2,
    day: 0.5,
    zenith: ['#000000', 0],
    horizon: ['#000000', 0],
    glow: ['#ff8a4a', 0.6],
    stars: 0,
    cloudAmbient: ['#8a7c80', 1],
    sun: ['#ff9a5a', 0.9],
    hemiSky: ['#8a9cc8', 0.45],
    hemiGround: ['#3a3226', 0.6],
    fog: ['#a8988e', 1],
    exposure: 1,
  },
  {
    elevDeg: 8,
    day: 0.5,
    zenith: ['#000000', 0],
    horizon: ['#000000', 0],
    glow: ['#000000', 0],
    stars: 0,
    cloudAmbient: ['#a8aab4', 1],
    sun: ['#ffbe86', 2],
    hemiSky: ['#9ab0d8', 0.35],
    hemiGround: ['#463e30', 0.6],
    fog: ['#a9b4c4', 1],
    exposure: 1,
  },
  {
    elevDeg: 20,
    day: 0.5,
    zenith: ['#000000', 0],
    horizon: ['#000000', 0],
    glow: ['#000000', 0],
    stars: 0,
    cloudAmbient: ['#c4c8d0', 1],
    sun: ['#ffe6c8', 3],
    hemiSky: ['#a8c0e6', 0.35],
    hemiGround: ['#4c4434', 0.6],
    fog: ['#b4c2d4', 1],
    exposure: 1,
  },
  {
    elevDeg: 90,
    day: 0.5,
    zenith: ['#000000', 0],
    horizon: ['#000000', 0],
    glow: ['#000000', 0],
    stars: 0,
    cloudAmbient: ['#d0d4dc', 1],
    sun: ['#fff6ec', 3.4],
    hemiSky: ['#b4caee', 0.35],
    hemiGround: ['#504836', 0.6],
    fog: ['#bccadc', 1],
    exposure: 1,
  },
];

export const ATMOSPHERE_TUNING = {
  /** Preetham parameters (three's `SkyMesh` example: 2 / 1 / 0.005 / 0.8); monsoon air, a little hazier. */
  preetham: { turbidity: 3, rayleigh: 1.2, mieCoefficient: 0.004, mieDirectionalG: 0.8 },
  moon: {
    /**
     * Moonlight at full moon, straight overhead; scaled by the lit fraction and elevation. A moon
     * just risen still gives 40% of it (the "moonlight minimum": thin air or not, a moonlit
     * night stays readable until the moon sets), fading in over its first few degrees.
     */
    light: ['#9fb0d8', 0.55] as Tint,
    /** The disc's radiance, its glow, and its radius on the sky (degrees; the real one is 0.26). */
    disc: ['#fff4e2', 3] as Tint,
    halo: ['#7f94bc', 0.25] as Tint,
    radiusDeg: 1.2,
    /** A full moon high up brightens the night sky this much. */
    skyZenith: ['#0d1830', 1] as Tint,
    skyHorizon: ['#1a2840', 1] as Tint,
  },
  /**
   * The key light's cascades are drawn only while it is at least this bright (linear, after the
   * weather's `light`, P18.1): a rain or storm night's moon (0.035, 0.021 at 22:00) changed no
   * pixel by more than 8 of 255 with every caster off, against a clear night's 0.18. Below it the
   * maps hold their last frame (unseen at that light) and the pass costs no draws; lightning's
   * key burst is far above it, so a strike still casts.
   */
  keyShadowMinIntensity: 0.04,
  /**
   * Until the scene has been drawn (the loading screen's warm-up) and for this many frames after,
   * the cascades draw their casters however dim the night: their passes' pipelines compile behind
   * the loading screen, not at a storm's first lightning (P18.8: WebGL Low compiled 19 programs
   * in a 201 ms frame at the first strike).
   */
  keyShadowWarmFrames: 2,
  /**
   * A flash that turns a dim night's cascades on keeps them on this long past its last bright
   * frame: a strike's strokes flicker across the threshold, and switching the cascades with each
   * one cost trains of 60–100 ms frames through every strike (P18.8). Longer than a stroke's gap.
   */
  keyShadowHoldS: 1.5,
  /**
   * Star cells: `grid` cells per unit of direction (~4π·grid²·1.5 cells cross the sky sphere), a
   * star in `density` of them: ~1,500 brighter stars, plus a fainter layer of ~5,000.
   */
  stars: { density: 0.0066, grid: 110, intensity: 1 },
  /**
   * The sky as every material's environment (diffuse and reflection), × this. Below 1: the sky
   * view has no ground, so its lower half (the horizon colour) overstates what a surface sees.
   */
  environment: 0.6,
  /** The smooth sky's texture (azimuth × elevation): ~0.7° a texel, clouds are soft anyway. */
  skyView: { width: 512, height: 256 },
  /** The cloud layer; its cover comes from the weather (`content/tuning/weather.ts`). */
  clouds: {
    scaleM: 900,
    /** Drift on the cloud plane, m/s at 1 km (downwind). */
    driftMps: 6,
    /** How much of the sun's / the moon's light their lit side takes. */
    sunLit: 0.4,
    moonLit: 0.25,
  },
} as const;
