import { DEFAULT_LEVEL, LEVELS } from '@content/levels/levels';
import type { LevelDef } from '@content/schemas/level.schema';
import { WORLDS } from '@content/world/worlds';
import type { OpenWorld } from '@game/world/world-level';
import { createOpenWorld, markerName, placeOnTerrain } from '@game/world/world-level';

export type ResolvedLevel = {
  readonly level: LevelDef;
  /** The streamed terrain world, for a level with a `world` (P4). */
  readonly world: OpenWorld | null;
  /** Set when a flag named something unknown (and the default was used instead). */
  readonly warning: string | null;
};

export type LevelFlags = {
  /** `?spawn=`: a marker to start at (an open world has one per POI: `?spawn=bazaar`). */
  readonly spawn?: string | undefined;
  /** `?seed=`: the open world's seed, replacing the layout's. */
  readonly seed?: number | undefined;
  /** An open world's start when `spawn` isn't given: the story's new game (P16.1). */
  readonly storySpawn?: { readonly poi: string; readonly yawDeg: number } | undefined;
};

const DEG = 180 / Math.PI;

/**
 * The level for `?level=`: a full id (`level:greybox`) or its short name (`greybox`). An open
 * world gets its terrain built and its POI markers placed; `?spawn=` then picks any marker,
 * facing the bazaar (the origin) from a POI that isn't the default spawn.
 */
export function resolveLevel(flag: string | undefined, flags: LevelFlags = {}): ResolvedLevel {
  const warnings: string[] = [];
  let level = DEFAULT_LEVEL;
  if (flag !== undefined) {
    const found = LEVELS[flag.startsWith('level:') ? flag : `level:${flag}`];
    if (found) level = found;
    else warnings.push(`?level=${flag} is not a known level; using ${DEFAULT_LEVEL.id}`);
  }

  let world: OpenWorld | null = null;
  if (level.world !== undefined) {
    const layout = WORLDS[level.world];
    if (!layout) throw new Error(`[level] ${level.id} names an unknown world ${level.world}`);
    world = createOpenWorld(layout, flags.seed);
    level = placeOnTerrain(level, world);
  }

  const story = flags.spawn === undefined && world !== null ? flags.storySpawn : undefined;
  const spawnFlag = flags.spawn ?? story?.poi;
  if (spawnFlag !== undefined) {
    const name = markerName(spawnFlag);
    const at = level.markers[name];
    if (at) {
      // Yaw 0 faces −z and positive turns left, so facing the origin from (x, z) is atan2(x, z).
      const facesBazaar = world !== null && name !== markerName(world.layout.spawn.poi);
      const yawDeg = story
        ? story.yawDeg
        : facesBazaar
          ? Math.atan2(at[0], at[2]) * DEG
          : level.spawn.yawDeg;
      level = {
        ...level,
        spawn: { position: at, yawDeg },
        markers: { ...level.markers, spawn: at },
      };
    } else {
      warnings.push(`?spawn=${spawnFlag} is not a marker of ${level.id}; using its spawn`);
    }
  }

  return { level, world, warning: warnings.length > 0 ? warnings.join('; ') : null };
}
