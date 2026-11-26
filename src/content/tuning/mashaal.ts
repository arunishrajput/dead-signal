/**
 * The mashaal (P17.2, GDD §7.6: "Pishach flee at 4 m. Burns for 120 s"): a rag torch lit at Kaal
 * Ghat's smouldering pyre and carried low in the left hand. Its fire is a circle about the player
 * that the Pishach won't stay in (the diya's rule, moving with him); its light a warm, restless
 * pool from just above the flame.
 */
export const MASHAAL_TUNING = {
  burnS: 120,
  /** The last seconds: the flame shrinks and its light with it. */
  lowS: 15,
  fleeRadiusM: 4,
  /** How often its circle is moved to where the player stands, s. */
  wardRefreshS: 0.25,
  /** The hand, low at the left, ahead of the eye (camera space: right, up, forward), m. */
  handOffsetM: [-0.3, -0.44, 0.42] as readonly [number, number, number],
  /** Where the staff points from the hand (camera space: right, up, back): up, forward, in. */
  headDir: [0.18, 0.8, -0.56] as readonly [number, number, number],
  /** The rag head's distance along the staff from the hand (the model's head is at +0.33). */
  headM: 0.36,
  kelvin: 1700,
  candela: 18,
  rangeM: 9,
  angleDeg: 88,
  penumbra: 1,
  flicker: { depth: 0.3, hz: 7 },
  /** The light hangs this far above the flame, and this far ahead of it (the view's way, level),
   * pointing down: its pool falls ahead on the ground, not on the staff below the flame. */
  lightRiseM: 0.35,
  lightAheadM: 0.6,
  /** The flame's glow (an HDR multiple of its colour: it blooms). */
  flameGlow: 3,
  /** The flame's cones: radius and height, m. */
  flameRadiusM: 0.04,
  flameHeightM: 0.16,
} as const;
