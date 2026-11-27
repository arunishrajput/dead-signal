import type { Condition } from '../schemas/narrative.schema';
import { ConditionSchema } from '../schemas/narrative.schema';

/**
 * The mast's ladder (P17.4, GDD §4 Night 5): climbable only on the last night, once the
 * generator has the station's power back (the climb is the night's way to its feeder).
 */
export const MAST_LADDER_OPEN: Condition = ConditionSchema.parse({
  all: [{ night: { min: 5 } }, { flag: 'flag:n5.power' }],
});
