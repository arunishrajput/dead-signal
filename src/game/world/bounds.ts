import type { BoundsTuning } from '@content/tuning/bounds';

type Point = { x: number; y: number; z: number };

/** What the bounds monitor knows (debug and P9's radio static read `edge`). */
export type BoundsState = {
  /** 0 well inside, rising to 1 at the playable edge (and beyond). */
  edge: number;
  /** How far inside the playable square the player is (negative: outside). */
  insideM: number;
  /** The last position the player stood safely (on the ground, inside); the spawn before one. */
  readonly lastSafe: Point;
  hasSafe: boolean;
  recoveries: number;
};

export type OutOfBounds = {
  readonly reason: 'outside' | 'below-ground';
  readonly recoverTo: Point;
};

export type BoundsMonitor = {
  readonly state: BoundsState;
  /**
   * Advances by `dtS` with the feet at (x, y, z). Returns where to put the player when they are
   * out of bounds or under the ground (the last safe position, else `fallback`), else null.
   */
  update(x: number, y: number, z: number, dtS: number): OutOfBounds | null;
};

function smoothstep(e0: number, e1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Soft and recoverable bounds (P4.8) for a square playable area of ±`playableM`: the edge factor
 * that thickens the fog, and recovery when the player ends up outside (past `outsideM`) or under
 * the terrain (by `belowGroundM`). Safe spots are recorded every `safeIntervalS` while the feet are
 * near the ground and inside the edge. Pure: the terrain comes in as a height function.
 */
export function createBoundsMonitor(options: {
  readonly playableM: number;
  readonly tuning: BoundsTuning;
  readonly groundHeight: (x: number, z: number) => number;
  /** Where to recover to before any safe spot was recorded (the level's spawn). */
  readonly fallback: readonly [number, number, number];
}): BoundsMonitor {
  const { playableM, tuning, groundHeight, fallback } = options;
  const r = tuning.recovery;
  const state: BoundsState = {
    edge: 0,
    insideM: playableM,
    lastSafe: { x: fallback[0], y: fallback[1], z: fallback[2] },
    hasSafe: false,
    recoveries: 0,
  };
  let sinceSafe = Number.POSITIVE_INFINITY;
  return {
    state,
    update(x, y, z, dtS) {
      const inside = playableM - Math.max(Math.abs(x), Math.abs(z));
      state.insideM = inside;
      state.edge = 1 - smoothstep(0, tuning.edgeRampM, inside);
      const ground = groundHeight(x, z);
      const outside = inside < -r.outsideM;
      const below = y < ground - r.belowGroundM;
      if (outside || below) {
        state.recoveries++;
        sinceSafe = Number.POSITIVE_INFINITY;
        return {
          reason: outside ? 'outside' : 'below-ground',
          recoverTo: { x: state.lastSafe.x, y: state.lastSafe.y, z: state.lastSafe.z },
        };
      }
      sinceSafe += dtS;
      if (
        sinceSafe >= r.safeIntervalS &&
        inside > r.safeInsetM &&
        Math.abs(y - ground) < r.safeHeightM
      ) {
        state.lastSafe.x = x;
        state.lastSafe.y = y;
        state.lastSafe.z = z;
        state.hasSafe = true;
        sinceSafe = 0;
      }
      return null;
    },
  };
}

/** Fog density for an edge factor: the base everywhere, rising (quadratically) to the edge's. */
export function boundsFogDensity(edge: number, tuning: BoundsTuning): number {
  return tuning.fogDensity + (tuning.edgeFogDensity - tuning.fogDensity) * edge * edge;
}
