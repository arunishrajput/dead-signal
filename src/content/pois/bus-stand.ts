import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The bus stand (P16.2, GDD §6.2, §10): the shelter, the booking booth and the last bus down that never left. Built by brief P16-T2-talkies-bus.
 */
const input: PoiPrefabInput = {
  id: 'prefab:bus-stand',
  poi: 'poi:bus-stand',
};

export const BUS_STAND_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
