/**
 * Hiding (GDD §7.5), the part P13.7 needs: get into a prefab's hide spot and out again. P14.7's
 * full hiding adds the peek camera and held breath.
 */
export type HidingTuning = {
  /** Getting in takes this long (a hold of `interact`), s (GDD: 0.6). Getting out is a press. */
  readonly enterS: number;
  /** The player stands this far in front of the spot while hidden, m (its focus point is reachable). */
  readonly frontM: number;
  /** The focus point's height above the spot's base, per kind, m. */
  readonly pointM: Readonly<
    Record<'almirah' | 'under-charpai' | 'water-tank' | 'woodpile', number>
  >;
  /** Hidden, the screen closes to this much of a vignette (the dark inside), 0–1. */
  readonly darkness: number;
};

export const HIDING_TUNING: HidingTuning = {
  enterS: 0.6,
  frontM: 0.75,
  pointM: { almirah: 1.1, 'under-charpai': 0.35, 'water-tank': 0.9, woodpile: 0.8 },
  darkness: 0.85,
};
