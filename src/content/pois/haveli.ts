import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Rawat Haveli (P17.1, GDD §4 Night 3, §6.2): the courtyard, the zenana, the portrait hall, the prayer room behind its combination, Dinesh's hiding room, the kitchen. Built by brief P17-T1-haveli-baoli.
 */
const input: PoiPrefabInput = {
  id: 'prefab:haveli',
  poi: 'poi:haveli',
};

export const HAVELI_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
