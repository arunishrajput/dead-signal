/**
 * Folk protections (P11.9, GDD §7.6): placing them and how long they hold. Creatures' reactions
 * come with P13–P14; these are the volumes they will read.
 */
export const PROTECTION_TUNING = {
  /** Where a placement may go: within reach of the eye, on ground no steeper than this. */
  reachM: 2.2,
  maxSlopeDeg: 30,
  diya: {
    /** Place and light (GDD: 2.5 s). Without matches it goes down unlit, lit later (1 s). */
    holdS: 2.5,
    lightHoldS: 1,
    /** The warm safe radius against Pishach and Listeners while it burns. */
    radiusM: 6,
    burnS: 60,
    /**
     * Uncovered in rain of at least `rainIntensity`, it gutters out after `rainOutS / rain`
     * seconds: a storm's downpour (1) in 5 s, steady rain (0.7) in 7, a drizzle (0.3) in 17.
     */
    rainIntensity: 0.25,
    rainOutS: 5,
    /** Its flame's light hangs this far over it, pointing down (the warm pool on the floor). */
    lightRiseM: 0.3,
    /** The flame: its height over the diya's base and HDR glow. */
    flameRiseM: 0.055,
    flameGlow: 6,
  },
  nail: {
    /** Driven into a door's frame (GDD: 2 s): the Chudail can't pass for 90 s. */
    holdS: 2,
    durationS: 90,
  },
  salt: {
    /** A line grows while held, up to `maxM` over `growS`; a shorter one than `minM` isn't poured. */
    growS: 2,
    maxM: 3,
    minM: 0.5,
    /** Pishach can't cross it for `durationS`; rain halves what's left (GDD). */
    durationS: 90,
    rainFactor: 0.5,
    /** How wide it's drawn and how far from it a crossing counts. */
    widthM: 0.08,
  },
  /**
   * Temple bells (P14.2b, GDD §7.6: the Bhairav Mandir's and the roadside bells): a ring stuns
   * creatures within `stunM` for `stunS`, once per bell per night, and is heard `heardM` off.
   */
  bell: {
    stunM: 25,
    stunS: 4,
    heardM: 40,
  },
} as const;
