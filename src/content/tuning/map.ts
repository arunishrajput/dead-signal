/** Bhola's map and the wristwatch (P11.8, GDD §11). */
export const MAP_TUNING = {
  /** A place is discovered (annotated on the map) from this close (its pad's edge + `padMarginM`). */
  discoverM: 35,
  padMarginM: 15,
  /** Standing this close to a known place, the map places you (no arrow otherwise). */
  landmarkM: 25,
  /** The map's and the watch's snapshot rates. */
  publishHz: 4,
} as const;
