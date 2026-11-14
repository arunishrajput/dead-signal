import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Primary Health Centre and the school hostel (P16.5, GDD §4 Night 2, §6.2): the cholera ward, the records room, the morgue, the dormitory, the classroom and the bell tower. Built by brief P16-T5-phc-hostel.
 */
const input: PoiPrefabInput = {
  id: 'prefab:phc-hostel',
  poi: 'poi:phc-hostel',
};

export const PHC_HOSTEL_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
