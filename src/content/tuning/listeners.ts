/**
 * The Listeners (P14.6, GDD §8.4, §7.7): the town's vanished people as shades. Inert except during
 * the Midnight Broadcast; then, while unobserved, they close in on the player and freeze the
 * instant they're seen; one that reaches you grabs and shunts you back into darkness. Lengths in
 * metres, angles in degrees unless named otherwise.
 */
export const LISTENERS_TUNING = {
  /**
   * The body every silhouette is built round (`game/ai/listeners/listener-mesh.ts`) and posed by
   * (the material): an adult's proportions, slumped. Children are the same body scaled down.
   */
  body: {
    heightM: 1.64,
    /** The hip joint and the knee (the shin's length) standing; seated, the hip is at the knee's height. */
    hipM: 0.86,
    kneeM: 0.47,
    /** The neck's pivot, where the head turns (forward of the spine: the shoulders slump). */
    neckM: 1.42,
    neckForwardM: 0.07,
    /** Seated, the body rises by this so the thighs rest on a 0.45 m seat (a bench, a stool). */
    seatLiftM: 0.03,
    /** Lying on a charpai: the back rests this far up (its rope sags to 0.375–0.405 m). */
    lieM: 0.5,
  },
  /** Per Listener, from its seeded variant. */
  variety: {
    /** Height scale of adults, and of the few children (`childShare` of the fill). */
    adult: [0.92, 1.05],
    child: [0.62, 0.76],
    childShare: 0.08,
    /** Width scale (gaunt to stout). */
    width: [0.86, 1.1],
  },
  head: {
    /** How far a head turns from the body toward its radio (GDD: "their heads all turn"). */
    maxTurnDeg: 115,
    /** Lying on its back, the head rolls toward the radio, but less far. */
    maxTurnLyingDeg: 75,
  },
  /** During the broadcast. */
  move: {
    /** GDD §8.4: up to 2.5 m/s, only while unobserved. */
    speedMps: 2.5,
    /** Only those this near the player wake and move (others stay where they are). */
    rangeM: 90,
    /** The movement's per-frame time slice; the rest catch up next frame (dt is per Listener). */
    sliceMs: 0.35,
    /** A Listener idle longer than this (it was out of the slice) takes at most this step. */
    maxStepS: 0.25,
    /** The ground under a moving one is looked up again after it has moved this far. */
    groundResampleM: 0.75,
    /** They come no nearer than this (a grab happens at `grab.reachM`, just beyond). */
    stopM: 0.55,
  },
  /** "Observed": in the view (with a margin) and not hidden behind the world. */
  observe: {
    /**
     * The body's box for the frustum test, by pose (× its scale): half its width round its middle
     * (lying: halfway along it) and its height, grown by `marginM` on every side. Tight: a shade
     * right behind the player is out of view (a bounding sphere would reach past the eye).
     */
    box: {
      stand: { halfM: 0.32, heightM: 1.7 },
      sit: { halfM: 0.55, heightM: 1.35 },
      lie: { halfM: 0.95, heightM: 0.75 },
    },
    marginM: 0.2,
    /** Sight rays from the eye go to the head first, then the chest. */
    headM: 1.5,
    chestM: 1.1,
    /** Rays a frame, round-robin over those in view; untested ones count as seen. */
    raysPerFrame: 48,
    /** Beyond this they can't be made out (the fog): never "seen". */
    maxDistanceM: 140,
  },
  grab: {
    /** A Listener whose step brings it this near (and at about the player's height) grabs. */
    reachM: 0.85,
    maxHeightDiffM: 1.8,
    /** No second grab for this long. */
    cooldownS: 6,
    /** GDD §7.7: shunted 30 m backwards, into darkness. */
    shuntM: 30,
    /** Bearings tried round straight behind, in order of preference. */
    bearingsDeg: [0, 18, -18, 36, -36, 60, -60, 90, -90],
    /** A spot lit less than this by lamps (`lightAt`, 0–1) is dark; the darkest wins otherwise. */
    darkLight: 0.04,
    /** Spots more than this above or below the player's feet (cliffs, the riverbed) are skipped. */
    maxDropM: 5,
    /** Nothing may stand over a spot higher than this above the ground (a roof, a wall, a trunk). */
    clearM: 0.6,
    /** Kept this far inside the world's edge, and this far from a river channel's edge. */
    edgeInsetM: 80,
    riverMarginM: 4,
  },
  /** Diyas: they never step into a circle; one lit on top of them backs them out to its edge. */
  ward: { marginM: 0.15 },
  /**
   * Drawing (per quality tier): near silhouettes to `nearM`, the low-poly far body to `farM`, both
   * fading through `fadeM` (dithered); at most `maxDrawn` drawn a frame (in the crowd's order).
   */
  render: {
    tiers: {
      low: { nearM: 14, farM: 70, maxDrawn: 600 },
      medium: { nearM: 20, farM: 90, maxDrawn: 1200 },
      high: { nearM: 26, farM: 110, maxDrawn: 2400 },
      ultra: { nearM: 34, farM: 130, maxDrawn: 4000 },
    },
    fadeM: 2.5,
  },
  /** The shade's cloth (`listener-material.ts`). Colours are sRGB hex. */
  material: {
    color: '#0d0e10',
    roughness: 0.82,
    /** Wet cloth (the weather's wetness): it darkens a little and takes a glossy film. */
    porosity: 0.3,
    film: 0.85,
    /** A faint cold rim (unlit, view-facing edges) so a silhouette reads against the dark. */
    rimColor: '#8ea2b8',
    rimStrength: 0.03,
    rimPower: 4,
  },
  /**
   * The memory of 1986 (P17.3, GDD §4 Night 4): the same people alive, sitting by their radios in
   * colour, dry; each fades (a dither, over `fadeShare` of the memory) at its own moment as the
   * names are read.
   */
  living: {
    skin: ['#8a5a3c', '#a26b46', '#6f4630', '#b07a52'],
    cloth: ['#7a2430', '#b08a2e', '#2f3f6e', '#d8cfb8', '#3d5a3a', '#8c4a2a'],
    roughness: 0.9,
    fadeShare: 0.12,
    /** A faint warm self-light (their radios' glow, the lamps of a lived-in night): they read. */
    glow: 0.14,
  },
} as const;
export type ListenersTuning = typeof LISTENERS_TUNING;
export type ListenerTier = keyof ListenersTuning['render']['tiers'];
