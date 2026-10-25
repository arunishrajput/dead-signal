import type { ScatterRules } from '../schemas/scatter.schema';
import type { WorldLayout } from '../schemas/world.schema';
import { KALAGHAT } from './layout';
import { KALAGHAT_SCATTER } from './scatter';

/** Every open-world layout, by id (a level's `world` names one). */
export const WORLDS: Readonly<Record<string, WorldLayout>> = {
  [KALAGHAT.id]: KALAGHAT,
};

/** Each world's scatter rules, by world id (a world without them stays bare). */
export const SCATTER_RULES: Readonly<Record<string, ScatterRules>> = {
  [KALAGHAT_SCATTER.world]: KALAGHAT_SCATTER,
};
