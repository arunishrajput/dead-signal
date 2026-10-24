import type { LevelDef } from '../schemas/level.schema';
import { GREYBOX } from './greybox';

/** Every hand-built level, by id. `?level=greybox` picks one by its short name. */
export const LEVELS: Readonly<Record<string, LevelDef>> = {
  [GREYBOX.id]: GREYBOX,
};

/** Until the open world exists (P4), the game starts in the greybox. */
export const DEFAULT_LEVEL: LevelDef = GREYBOX;
