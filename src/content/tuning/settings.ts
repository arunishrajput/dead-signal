/** Player settings: defaults and allowed ranges (GDD §7.1 camera, §11 accessibility). */

export type Range = { readonly min: number; readonly max: number; readonly default: number };

export const SETTINGS_TUNING = {
  /** The frame rate setting's cap (P18.5; PRD §6.1's 60 fps target). */
  frameRateCapFps: 60,
  /** Vertical field of view in degrees (GDD §7.1: 75°, 60–100). */
  fovDeg: { min: 60, max: 100, default: 75 },
  /** Multiplier on the base mouse look rate. */
  mouseSensitivity: { min: 0.1, max: 4, default: 1 },
  /** Linear gain per bus, 0 to 1. Master starts below 1 to leave headroom for loud scares. */
  volume: {
    master: { min: 0, max: 1, default: 0.8 },
    bus: { min: 0, max: 1, default: 1 },
  },
} as const satisfies {
  readonly frameRateCapFps: number;
  readonly fovDeg: Range;
  readonly mouseSensitivity: Range;
  readonly volume: { readonly master: Range; readonly bus: Range };
};
