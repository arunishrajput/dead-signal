/**
 * What the AI asks the navmesh (ARCHITECTURE §15; P13.5–P13.7 are written against it). Engine
 * layer: game-agnostic, no game imports. A level without tiles answers every query with null or
 * false.
 */
export type NavVec3 = { x: number; y: number; z: number };

/** A corner of a straight path. `link`: the off-mesh link this corner starts (a door's id), else null. */
export type NavWaypoint = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly link: string | null;
};

export type NavPathResult = {
  readonly points: readonly NavWaypoint[];
  /** True when `to` couldn't be reached: the path ends at the nearest reachable point. */
  readonly partial: boolean;
};

export type NavQuery = {
  /** Is there a built tile under (x, z)? */
  covers(x: number, z: number): boolean;
  /** Nearest point on the mesh within `searchM` horizontally (default from tuning); false if none. */
  closest(p: NavVec3, out: NavVec3, searchM?: number): boolean;
  /** A straight path between the mesh points nearest `from` and `to`; null if either end is off the mesh. */
  path(from: NavVec3, to: NavVec3, maxPoints?: number): NavPathResult | null;
  /** A random point on the mesh reachable from `center`, within `radiusM`; false if none. */
  randomAround(center: NavVec3, radiusM: number, rand: () => number, out: NavVec3): boolean;
  /** Can an agent walk straight from a to b on the mesh (navcat's raycast)? */
  walkable(a: NavVec3, b: NavVec3): boolean;
  /** Bumps whenever a tile or a link is added or removed (holders of paths re-path). */
  readonly version: number;
};
