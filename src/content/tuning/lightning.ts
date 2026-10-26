/**
 * Lightning (P7.6, `game/atmosphere/lightning.ts`, GDD §6.3, §11): how often it strikes comes from
 * the weather's `lightning` (strikes a minute); these shape each strike, its light and its
 * thunder. Distances from the player in metres; times in real seconds. Tweak live with `?debug`
 * (the Lightning folder strikes on demand), then copy here.
 */
export type LightningTuning = {
  /** Where the weather's strikes fall: closer ones are rarer; never two within `minGapS`. */
  readonly strikes: {
    readonly minDistanceM: number;
    readonly maxDistanceM: number;
    readonly minGapS: number;
  };
  /**
   * The flash comes from the cloud over the strike: its elevation is that cloud base seen from the
   * player, clamped (a far strike would otherwise light the valley from the horizon).
   */
  readonly cloudBaseM: number;
  readonly elevationDeg: readonly [min: number, max: number];
  /** A strike's brightness: 1 at `referenceM`, inversely with distance, clamped. */
  readonly intensity: { readonly referenceM: number; readonly min: number; readonly max: number };
  /**
   * A strike's strokes (a return stroke and its restrikes down the same channel): how many, the
   * gaps between them, each one's attack and decay (later ones weaker), and the cloud's afterglow.
   */
  readonly flash: {
    readonly strokes: readonly [min: number, max: number];
    readonly gapS: readonly [min: number, max: number];
    readonly attackS: number;
    readonly decayS: readonly [min: number, max: number];
    readonly restrike: readonly [min: number, max: number];
    readonly afterglow: { readonly share: number; readonly decayS: number };
  };
  /**
   * Photosensitivity mode (GDD §11, WCAG 2.3.1): one slow, dimmer swell per strike and no
   * restrikes, the strikes further apart. Never more than one flash a second.
   */
  readonly gentle: {
    readonly peak: number;
    readonly attackS: number;
    readonly decayS: number;
    readonly minGapS: number;
  };
  /**
   * The light a flash of brightness 1 throws (sRGB colour, linear multipliers): the burst on the
   * key light (with its shadows), the sky's fill, the clouds and the sky between them, the fog.
   */
  readonly light: {
    readonly color: string;
    readonly key: number;
    readonly fill: number;
    readonly fillGround: number;
    readonly clouds: number;
    readonly fog: number;
  };
  /** Thunder reaches the player `distance / soundMps` after the flash; as loud as `referenceM` / distance. */
  readonly thunder: { readonly soundMps: number; readonly referenceM: number };
};

export const LIGHTNING_TUNING: LightningTuning = {
  strikes: { minDistanceM: 1500, maxDistanceM: 9000, minGapS: 4 },
  cloudBaseM: 1400,
  elevationDeg: [14, 60],
  intensity: { referenceM: 2500, min: 0.25, max: 1.6 },
  flash: {
    strokes: [2, 4],
    // Short enough, and far enough apart, that the light dips between strokes: a flicker.
    gapS: [0.06, 0.18],
    attackS: 0.012,
    decayS: [0.03, 0.075],
    restrike: [0.45, 0.9],
    afterglow: { share: 0.22, decayS: 0.55 },
  },
  gentle: { peak: 0.35, attackS: 0.4, decayS: 1.2, minGapS: 8 },
  // A hard, cold light with deep shadows: a strong key, little fill (a flat grey day otherwise).
  light: {
    color: '#c4d2ff',
    key: 3.2,
    fill: 0.22,
    fillGround: 0.05,
    clouds: 0.65,
    fog: 0.022,
  },
  thunder: { soundMps: 343, referenceM: 1500 },
};
