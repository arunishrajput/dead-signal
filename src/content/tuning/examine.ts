/** The examine view (P11.5, GDD §7.10: rotate and zoom any item). */
export const EXAMINE_TUNING = {
  /** The camera's field of view; the item is framed to fill `fill` of its height at zoom 1. */
  fovDeg: 30,
  fill: 0.6,
  /** Zoom range (1 = framed whole). */
  zoom: { min: 1, max: 4 },
  /** Turning: radians per pixel dragged, per second held (keys, a pad), and the pitch limit. */
  turnRadPerPx: 0.008,
  turnRadPerS: 2.2,
  maxPitchDeg: 85,
  /** Zooming: per wheel notch and per second held. */
  zoomPerNotch: 1.15,
  zoomPerS: 1.8,
  /** A hidden detail must stay in view this long to be found. */
  dwellS: 0.6,
  /** The world behind, dimmed (0 none, 1 black). */
  dim: 0.78,
  /** The item's lights: a warm key from the upper left, a cool fill, a rim from behind. */
  light: { key: 2.6, fill: 0.7, rim: 1.4, ambient: 0.25 },
} as const;
