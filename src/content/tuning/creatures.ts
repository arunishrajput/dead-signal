import type { AiLodTuning } from '@engine/ai/lod';

/**
 * What every creature shares (ARCHITECTURE §15): AI LOD, tick rates, the ray budget, spawning.
 * Each creature's own numbers live in `content/creatures/<id>.ts`.
 */
export type CreaturesTuning = {
  /** Near ≤ 60 m (full), Far ≤ 250 m (abstract movement), Dormant beyond (despawned). */
  readonly lod: AiLodTuning;
  /** Perception (sight, hearing, awareness) per creature, Hz; staggered across creatures. */
  readonly perceptionHz: number;
  /** The brain (HFSM) per creature, Hz. */
  readonly brainHz: number;
  /**
   * Line-of-sight rays a perception tick may cast per creature: the player's eye, then their
   * chest when the eye is blocked. Hearing's occlusion ray comes out of the same budget.
   */
  readonly raysPerTick: number;
  /** Far creatures walk their waypoint graph at this speed, m/s (no physics, no body). */
  readonly farSpeedMps: number;
  readonly spawn: {
    /** GDD §9: always out of the player's sight, at least this far, on the navmesh, m. */
    readonly minDistanceM: number;
    readonly maxDistanceM: number;
    /** Random points tried before giving up for this tick. */
    readonly attempts: number;
    /** A spawn point counts as out of sight when outside this view cone (deg) or occluded. */
    readonly viewConeDeg: number;
  };
  /** Ground probe: the creature's feet follow the navmesh's surface within this, m. */
  readonly groundSearchM: number;
  /** Debug draw of perception (cones, paths, labels) updates at this rate, Hz. */
  readonly debugHz: number;
};

export const CREATURES_TUNING: CreaturesTuning = {
  // A whole pack (up to 5, P14.4) and the Chudail can be near at once.
  lod: { nearM: 60, farM: 250, hysteresisM: 8, maxNear: 6, engagedMaxM: 120 },
  perceptionHz: 10,
  brainHz: 10,
  raysPerTick: 2,
  farSpeedMps: 1.3,
  spawn: { minDistanceM: 25, maxDistanceM: 55, attempts: 12, viewConeDeg: 100 },
  groundSearchM: 2,
  debugHz: 10,
};
