import type { LevelDef } from '../schemas/level.schema';
import { ASSET_VIEWER } from './assets';
import { GREYBOX } from './greybox';
import { MATERIAL_BALLS } from './materials';
import { OPEN_WORLD } from './world';

/**
 * Every level, by id. `?level=greybox`, `assets`, `materials` or `world` picks one by short name.
 */
export const LEVELS: Readonly<Record<string, LevelDef>> = {
  [GREYBOX.id]: GREYBOX,
  [ASSET_VIEWER.id]: ASSET_VIEWER,
  [MATERIAL_BALLS.id]: MATERIAL_BALLS,
  [OPEN_WORLD.id]: OPEN_WORLD,
};

/** The game starts in the open world (since P4); `?level=greybox` keeps the test level. */
export const DEFAULT_LEVEL: LevelDef = OPEN_WORLD;
