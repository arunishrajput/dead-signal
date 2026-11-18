import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The iron bridge (P17.2, GDD §4 Night 4, §6.2): the ghat road's old truss over the Syahi Gad, filling the road's gap over the river. Built by brief P17-T2-kaal-ghat.
 */
const input: PoiPrefabInput = {
  id: 'prefab:iron-bridge',
  poi: 'poi:iron-bridge',
};

export const IRON_BRIDGE_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
