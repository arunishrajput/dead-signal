/**
 * Hiding (GDD §7.5; P13.7 the getting in and out, P14.7 the rest): where the player is while
 * hidden and what they see, peeking, held breath, and what a searching creature can hear.
 */
type HideKindId = 'almirah' | 'under-charpai' | 'water-tank' | 'woodpile';

export type HidingTuning = {
  /** Getting in takes this long (a hold of `interact`), s (GDD: 0.6). Getting out is a press. */
  readonly enterS: number;
  /** The player stands this far in front of the spot while hidden (clear of its collider), m. */
  readonly frontM: Readonly<Record<HideKindId, number>>;
  /** The focus point's height above the spot's base, per kind, m. */
  readonly pointM: Readonly<Record<HideKindId, number>>;
  /**
   * The hidden view per kind: the eye `inM` from the front toward the spot (inside an almirah,
   * under a charpai; 0 for crouching behind cover), `eyeM` above the ground, looking out of the
   * spot (`out`) or at the cover (peeking round it); `shade` how dark it is (the screen's vignette).
   */
  readonly view: Readonly<
    Record<
      HideKindId,
      { readonly inM: number; readonly eyeM: number; readonly out: boolean; readonly shade: number }
    >
  >;
  /** Hidden, the view turns at most this far from where it faces: yaw and pitch, degrees. */
  readonly lookDeg: { readonly yaw: number; readonly pitch: number };
  /** Peeking (Q/E): the eye shifts this far aside, the dark opens to this share of its shade. */
  readonly peek: {
    readonly shiftM: number;
    readonly shade: number;
    readonly blendS: number;
    /** A creature this close that looks your way sees you peeking, m. */
    readonly exposedM: number;
  };
  /** Breath (Space while hidden; GDD: 8 s, then a gasp heard 6 m off, 6 s to recover). */
  readonly breath: {
    readonly holdS: number;
    readonly gaspM: number;
    readonly recoverS: number;
    /** Hidden and breathing, a creature this close hears it (the dark of the spot no help), m. */
    readonly breathM: number;
    /** …and this close when the heart races (≥ `fastBpm`). */
    readonly breathFastM: number;
    readonly fastBpm: number;
    /** Breathing is heard in pulses this often, Hz. */
    readonly pulseHz: number;
  };
};

export const HIDING_TUNING: HidingTuning = {
  enterS: 0.6,
  frontM: { almirah: 0.75, 'under-charpai': 0.75, 'water-tank': 1.05, woodpile: 0.95 },
  pointM: { almirah: 1.1, 'under-charpai': 0.35, 'water-tank': 0.9, woodpile: 0.8 },
  view: {
    // At the crack between its doors (just past their plane): a narrow, dark view out.
    almirah: { inM: 0.45, eyeM: 1.5, out: true, shade: 0.85 },
    'under-charpai': { inM: 0.6, eyeM: 0.28, out: true, shade: 0.7 },
    'water-tank': { inM: 0, eyeM: 0.95, out: false, shade: 0.35 },
    woodpile: { inM: 0, eyeM: 0.85, out: false, shade: 0.35 },
  },
  lookDeg: { yaw: 40, pitch: 25 },
  peek: { shiftM: 0.38, shade: 0.35, blendS: 0.25, exposedM: 6 },
  breath: {
    holdS: 8,
    gaspM: 6,
    recoverS: 6,
    breathM: 1.6,
    breathFastM: 2.6,
    fastBpm: 130,
    pulseHz: 2,
  },
};
