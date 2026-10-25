import type { WorldLayout } from '../schemas/world.schema';
import { KALAGHAT } from './layout';

/** Every open-world layout, by id (a level's `world` names one). */
export const WORLDS: Readonly<Record<string, WorldLayout>> = {
  [KALAGHAT.id]: KALAGHAT,
};
