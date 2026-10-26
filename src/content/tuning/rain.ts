import type { RainSettings } from '@engine/render/rain';

/**
 * Rain (P7.4, `engine/render/rain.ts`, GDD §6.3): how many drops fall comes from the weather's
 * `rain` and the tier's `QualitySettings.rain`; these shape them. Lengths in metres.
 */
export const RAIN_TUNING: RainSettings & {
  /** The wind drifts the rain at this × its strength, m/s. */
  readonly windDriftMps: number;
} = {
  boxM: [36, 20, 36],
  // Drizzle drifts down; a monsoon downpour falls near its terminal speed.
  speedMps: [3.5, 9],
  widthM: 0.006,
  minPixels: 1.2,
  exposureS: 0.035,
  maxStreakM: 0.6,
  ambientGain: 3,
  lightGain: 0.04,
  maxShelters: 16,
  shelterRangeM: 40,
  splash: { perSecond: 700, radiusM: 12, lifeS: 0.35, sizeM: 0.14, gain: 1.6 },
  windDriftMps: 4.5,
};
