import type { NavTuning } from '@content/tuning/nav';
import { NAV_TUNING } from '@content/tuning/nav';
import type { NavBuildConfig } from '@engine/nav/config';
import type { NavWorld } from '@engine/nav/nav-world';
import { createNavWorld } from '@engine/nav/nav-world';
import type { PoiFootprint } from '@game/world/buildings-streamer';
import type { DoorInfo, DoorLink } from '@game/world/door-system';
import type { NavGrid } from './nav-config';
import { navBuildConfig, navWorldOptions } from './nav-config';

/** What the open world's buildings tell the navmesh (published by `WorldBuildings`). */
export type NavBuildings = {
  /** A near POI overlapping the rect hasn't all its colliders in place yet. */
  pending(x0: number, z0: number, x1: number, z1: number): boolean;
  /** The door registry's live links (the same objects, refreshed on each call). */
  doorLinks(): readonly DoorLink[];
  /** Every built POI's doors (allocates: read when the set of doors changes). */
  doors(): readonly DoorInfo[];
};

/** The part of the level's nav the world's layers call. */
/**
 * Who wants the navmesh now (P13.9: it costs a worker and main-thread steps, so it streams only
 * while wanted): the creatures while any is in the world, the debug view, a test.
 */
export type NavDemand = {
  /** `source` wants tiles round the player (true) or no longer does (false). */
  set(source: string, on: boolean): void;
  /** Anyone wants them. */
  readonly active: boolean;
};

export type LevelNavHooks = {
  /** Publishes the buildings; returns the remover. */
  attachBuildings(buildings: NavBuildings): () => void;
  /** A POI's colliders came into place or were parked: rebuild the tiles under its footprint. */
  poiChanged(footprint: PoiFootprint): void;
};

/** Rebuilds wanted tiles over a rect: the tile streamer's, while it runs. */
type Invalidate = (x0: number, z0: number, x1: number, z1: number) => void;

/**
 * A level's navmesh (P13.1): the live world (`LevelEnv.nav`, the AI's queries), its build
 * settings, and the hooks the world's layers publish to. `LevelScene` creates it; `LevelNav`
 * streams its tiles while mounted inside `<Physics>`.
 */
export type LevelNav = LevelNavHooks & {
  readonly world: NavWorld;
  /** Tiles stream only while this is active (no creature, no cost). */
  readonly demand: NavDemand;
  readonly grid: NavGrid;
  readonly config: NavBuildConfig;
  readonly tuning: NavTuning;
  /** The buildings published now, or null (test levels, before the world's POIs mount). */
  buildings(): NavBuildings | null;
  /** The tile streamer installs its invalidation while it runs. */
  setInvalidate(invalidate: Invalidate | null): void;
};

/** A footprint's plan bounds (a circle's square). */
export function footprintBounds(fp: PoiFootprint): {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
} {
  if (fp.kind === 'box') return { x0: fp.minX, z0: fp.minZ, x1: fp.maxX, z1: fp.maxZ };
  return {
    x0: fp.x - fp.radiusM,
    z0: fp.z - fp.radiusM,
    x1: fp.x + fp.radiusM,
    z1: fp.z + fp.radiusM,
  };
}

/** True when the footprint's bounds overlap the rect. */
export function footprintOverlaps(
  fp: PoiFootprint,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): boolean {
  if (fp.kind === 'box') return fp.maxX >= x0 && fp.minX <= x1 && fp.maxZ >= z0 && fp.minZ <= z1;
  return (
    fp.x + fp.radiusM >= x0 &&
    fp.x - fp.radiusM <= x1 &&
    fp.z + fp.radiusM >= z0 &&
    fp.z - fp.radiusM <= z1
  );
}

export function createLevelNav(grid: NavGrid, tuning: NavTuning = NAV_TUNING): LevelNav {
  const world = createNavWorld(navWorldOptions(tuning, grid));
  let buildings: NavBuildings | null = null;
  let invalidate: Invalidate | null = null;
  const wanting = new Set<string>();
  const demand: NavDemand = {
    set(source, on) {
      if (on) wanting.add(source);
      else wanting.delete(source);
    },
    get active() {
      return wanting.size > 0;
    },
  };
  return {
    world,
    demand,
    grid,
    config: navBuildConfig(tuning, grid),
    tuning,
    buildings: () => buildings,
    attachBuildings(b) {
      buildings = b;
      return () => {
        if (buildings === b) buildings = null;
      };
    },
    poiChanged(footprint) {
      const r = footprintBounds(footprint);
      invalidate?.(r.x0, r.z0, r.x1, r.z1);
    },
    setInvalidate(next) {
      invalidate = next;
    },
  };
}
