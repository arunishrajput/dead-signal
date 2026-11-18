import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The relay station's staff quarters (P17.4, GDD §4 Night 5): a row of Jan Vani quarters on the ridge below the station, the Negis' among them (Vikram's height marks on the doorframe). Built by brief P17-T3-relay-station.
 */
const input: PoiPrefabInput = {
  id: 'prefab:staff-quarters',
  poi: 'poi:staff-quarters',
};

export const STAFF_QUARTERS_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
