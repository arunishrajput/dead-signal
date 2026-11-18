import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Kaal Ghat and the bargad (P17.2, GDD §2.3, §4 Night 4, §6.2): the cremation ground's steps down to the Syahi Gad, its pyres, and the great banyan where the Vetala hangs. Built by brief P17-T2-kaal-ghat.
 */
const input: PoiPrefabInput = {
  id: 'prefab:kaal-ghat',
  poi: 'poi:kaal-ghat',
};

export const KAAL_GHAT_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
