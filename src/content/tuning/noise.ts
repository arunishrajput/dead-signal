import type { SurfaceId } from '../world/surfaces';

/** The noise model (GDD §7.4): radii in meters, before surface multipliers. */
export type NoiseTuning = {
  readonly radiusM: {
    readonly crouch: number;
    readonly walk: number;
    readonly sprint: number;
    /** Landing from a jump; scaled by the impact speed relative to a jump's. */
    readonly land: number;
    readonly exhaustedBreathing: number;
    readonly radio: number;
    readonly doorOpen: number;
    readonly doorSlam: number;
    readonly knockOver: number;
    readonly bells: number;
  };
  /** Footfall loudness per surface (GDD §7.4; unlisted surfaces are 1). */
  readonly surface: Readonly<Record<SurfaceId, number>>;
  /** Full rain masks noise by this factor (weather arrives in P7). */
  readonly rainMask: number;
  /** Movement and breathing noise go out as pulses at this rate (events aren't per-frame streams). */
  readonly pulseHz: number;
  /** Below this speed the player is still and silent. */
  readonly stillMps: number;
  /** Landings softer than this fall speed make no noise (a step down, not a jump). */
  readonly minLandingMps: number;
  /** A landing louder than a jump's is capped at this multiple of `land`. */
  readonly maxLandingScale: number;
};

export const NOISE_TUNING: NoiseTuning = {
  radiusM: {
    crouch: 1.5,
    walk: 4,
    sprint: 16,
    land: 8,
    exhaustedBreathing: 6,
    radio: 8,
    doorOpen: 5,
    doorSlam: 15,
    knockOver: 10,
    bells: 40,
  },
  surface: {
    stone: 1,
    dirt: 1,
    grass: 0.7,
    gravel: 1.3,
    mud: 0.8,
    wood: 1.2,
    tin: 2,
    glass: 2,
    puddle: 1.5,
    carpet: 0.5,
  },
  rainMask: 0.7,
  pulseHz: 4,
  stillMps: 0.15,
  minLandingMps: 2,
  maxLandingScale: 1.5,
};
