import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Rajmahal Talkies (P16.2, GDD §6.2): the town's single-screen cinema, its lobby, auditorium and projection room. Built by brief P16-T2-talkies-bus.
 */
const input: PoiPrefabInput = {
  id: 'prefab:talkies',
  poi: 'poi:talkies',
};

export const TALKIES_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
