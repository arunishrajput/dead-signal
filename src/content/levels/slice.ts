import { LevelSchema } from '../schemas/level.schema';
import type { WeatherId } from '../schemas/weather.schema';
import { OPEN_WORLD } from './world';

/**
 * The vertical slice (BUILD_PLAN P8.6, `?level=slice`): the open world with the Atmospheric Walk
 * scripted over it. Milestone M3: the game looks and feels like the target.
 */
export const SLICE_LEVEL = LevelSchema.parse({
  ...OPEN_WORLD,
  id: 'level:slice',
  script: 'script:atmospheric-walk',
});

export type WalkStage = {
  /** Where along the highway (metres from the dhaba junction) the stage begins. */
  readonly atM: number;
  /** The weather turns toward this over `blendS` real seconds (the Director's override). */
  readonly weather?: { readonly id: WeatherId; readonly blendS: number };
  /**
   * The reveal: the lamps by a spot `aheadM` further along the road go out, and `leadS` later,
   * in the dark, a lightning strike from `bearingOffsetDeg` off the road ahead, `distanceM` away,
   * shows a figure standing there; it is gone once the flash has passed (at least `minS`, at most
   * `maxS` after the strike).
   */
  readonly reveal?: {
    readonly aheadM: number;
    readonly leadS: number;
    readonly strike: { readonly bearingOffsetDeg: number; readonly distanceM: number };
    readonly minS: number;
    readonly maxS: number;
  };
};

/**
 * The Atmospheric Walk: from the dhaba junction at 18:30 on Night 1, in a drizzle, down the
 * highway to the bazaar's first streetlights as night falls (the default 30× clock: the lamps
 * warm up from 18:50, about 40 s in; full dark by the walk's end). The rain builds as you go, a
 * storm gathers over the bazaar, and under the approach's first lamps a flash shows someone on
 * the road. No new systems: the clock, the weather and lightning Directors, the streetlights.
 */
export const ATMOSPHERIC_WALK = {
  start: { poi: 'poi:dhaba', night: 1, time: '18:30', weather: 'drizzle' as WeatherId },
  /** The road walked; stages trigger by the player's distance along it. */
  road: 'road:highway',
  /** Off the road by more than this, the walk doesn't advance. */
  maxOffRoadM: 40,
  stages: [
    { atM: 0, weather: { id: 'drizzle', blendS: 0 } },
    { atM: 180, weather: { id: 'rain', blendS: 120 } },
    { atM: 560, weather: { id: 'storm', blendS: 60 } },
    {
      atM: 790,
      reveal: {
        aheadM: 24,
        leadS: 1.8,
        strike: { bearingOffsetDeg: 25, distanceM: 600 },
        minS: 0.25,
        maxS: 1.2,
      },
    },
  ] satisfies readonly WalkStage[],
  /** The figure: a dark silhouette, this tall. */
  figure: { heightM: 1.85, shoulderM: 0.42, color: '#0c0b0a' },
} as const;
