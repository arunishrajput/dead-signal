/**
 * Streetlights (P6.7, GDD §13: sodium orange): low-pressure sodium lamps on bracket arms fixed to
 * the highway's electric poles, as on hill roads in the 1990s, by the dhaba junction and on the
 * approach to the bazaar. The town's power has been dead since 1986, yet some burn (GDD §4); some
 * are dead, some failing, some buzz. Flicker shapes: `engine/render/flicker.ts`. Lengths in metres.
 */
export type StreetlightTuning = {
  /** Stretches of a road whose poles carry a lamp, from/to metres along it (negative: from the end). */
  readonly stretches: readonly {
    readonly road: string;
    readonly fromM: number;
    readonly toM: number;
  }[];
  /**
   * Shares of the lamps (by a hash of each, salted) that are dead, failing or buzzing; the rest
   * steady. The salt is chosen so the junction, the first stretch anyone sees, has lamps burning.
   */
  readonly states: {
    readonly dead: number;
    readonly failing: number;
    readonly buzz: number;
    readonly salt: number;
  };
  /** The bracket: up the pole to its foot, how far it reaches out over the road, its rise. */
  readonly bracket: {
    readonly heightM: number;
    readonly reachM: number;
    readonly riseM: number;
    readonly radiusM: number;
    readonly color: string;
  };
  /** The lamp head (a box under the bracket's end) and its glowing glass. */
  readonly head: {
    readonly sizeM: readonly [number, number, number];
    readonly color: string;
    /** The glass's colour and its glow (emissive) at full output. */
    readonly glass: string;
    readonly glow: number;
  };
  /** A soft halo card round the lamp (additive), so it glows without bloom. */
  readonly halo: { readonly sizeM: number; readonly intensity: number };
  /** The light: sodium orange, candela, reach, cone (half-angle, degrees) and penumbra. */
  readonly light: {
    readonly color: string;
    readonly intensity: number;
    readonly rangeM: number;
    readonly angleDeg: number;
    readonly penumbra: number;
    /** Lamps by the junction and the bazaar matter more than the road between (slot priority). */
    readonly priority: number;
  };
  /**
   * When they burn, minutes after midnight: on at dusk, each lamp up to `staggerMin` game minutes
   * after `onMin` (photocells differ) warming up over `warmS` real seconds; off at dawn.
   */
  readonly schedule: {
    readonly onMin: number;
    readonly offMin: number;
    readonly staggerMin: number;
    readonly warmS: number;
    readonly offFadeS: number;
  };
  readonly flicker: {
    readonly failing: {
      readonly cycleS: number;
      readonly offS: number;
      readonly strikeS: number;
      readonly warmS: number;
    };
    readonly buzz: { readonly depth: number; readonly hz: number };
  };
};

export const STREETLIGHT_TUNING: StreetlightTuning = {
  stretches: [
    // The dhaba junction, where the highway starts.
    { road: 'road:highway', fromM: 0, toM: 160 },
    // The last half-kilometre into the bazaar.
    { road: 'road:highway', fromM: -520, toM: -1 },
  ],
  states: { dead: 0.25, failing: 0.2, buzz: 0.3, salt: 24 },
  bracket: { heightM: 6.6, reachM: 1.6, riseM: 0.45, radiusM: 0.035, color: '#5d5a54' },
  head: { sizeM: [0.32, 0.12, 0.58], color: '#3e3d3a', glass: '#ffa040', glow: 3.5 },
  halo: { sizeM: 1.7, intensity: 0.35 },
  light: {
    color: '#ff9a3c',
    intensity: 160,
    rangeM: 22,
    angleDeg: 62,
    penumbra: 0.55,
    priority: 1,
  },
  schedule: { onMin: 18 * 60 + 50, offMin: 5 * 60 + 20, staggerMin: 8, warmS: 6, offFadeS: 1.5 },
  flicker: {
    failing: { cycleS: 24, offS: 4, strikeS: 2, warmS: 7 },
    buzz: { depth: 0.07, hz: 14 },
  },
};
