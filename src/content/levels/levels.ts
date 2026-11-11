import type { LevelDef } from '../schemas/level.schema';
import { ASSET_VIEWER } from './assets';
import { CREATURE_LEVEL } from './creature';
import { GREYBOX } from './greybox';
import { KIT_LEVEL } from './kit';
import { MATERIAL_BALLS } from './materials';
import { SLICE_LEVEL } from './slice';
import { OPEN_WORLD } from './world';

/**
 * Every level, by id. `?level=greybox`, `assets`, `materials`, `kit`, `world`, `slice` or `creature` picks one
 * by short name.
 */
export const LEVELS: Readonly<Record<string, LevelDef>> = {
  [GREYBOX.id]: GREYBOX,
  [ASSET_VIEWER.id]: ASSET_VIEWER,
  [MATERIAL_BALLS.id]: MATERIAL_BALLS,
  [KIT_LEVEL.id]: KIT_LEVEL,
  [OPEN_WORLD.id]: OPEN_WORLD,
  [SLICE_LEVEL.id]: SLICE_LEVEL,
  [CREATURE_LEVEL.id]: CREATURE_LEVEL,
};

/** The game starts in the open world (since P4); `?level=greybox` keeps the test level. */
export const DEFAULT_LEVEL: LevelDef = OPEN_WORLD;
