import type { LevelDef } from '../schemas/level.schema';
import { ASSET_VIEWER } from './assets';
import { GREYBOX } from './greybox';
import { MATERIAL_BALLS } from './materials';

/** Every hand-built level, by id. `?level=greybox`, `assets` or `materials` picks one by short name. */
export const LEVELS: Readonly<Record<string, LevelDef>> = {
  [GREYBOX.id]: GREYBOX,
  [ASSET_VIEWER.id]: ASSET_VIEWER,
  [MATERIAL_BALLS.id]: MATERIAL_BALLS,
};

/** Until the open world exists (P4), the game starts in the greybox. */
export const DEFAULT_LEVEL: LevelDef = GREYBOX;
