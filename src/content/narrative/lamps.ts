import type { LampRule } from '../schemas/narrative.schema';
import { LampRulesSchema } from '../schemas/narrative.schema';

/**
 * POI lamps the story switches (P17): each on while its condition holds. Night 3: Dinesh's lantern
 * burns until the broadcast takes him (his room found with the radio still on and the lamp out).
 * Night 5's station lamps come on with the generator (P17.4).
 */
export const LAMP_RULES: readonly LampRule[] = LampRulesSchema.parse([
  { lamp: 'poi:haveli/light:dinesh-lamp', on: { not: { flag: 'flag:n3.dinesh-gone' } } },
]);
