import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Post Office and Telephone Exchange (P16.4, GDD §4 Night 2, §6.2): the counter, the sorting room, the letter sacks to Aadhi Raat and the switchboard. Built by brief P16-T4-post-exchange.
 */
const input: PoiPrefabInput = {
  id: 'prefab:post-exchange',
  poi: 'poi:post-exchange',
};

export const POST_EXCHANGE_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
