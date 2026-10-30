import type { PoiId, PoiPrefab } from '../schemas/prefab.schema';
import { TEST_PREFAB } from './test-prefab';

/**
 * Every POI's prefab by POI id (P10.2, ARCHITECTURE §10.4). The test prefab only until P10.6
 * dresses the dhaba, the bazaar and the mandir.
 */
export const POI_PREFABS: Readonly<Record<PoiId, PoiPrefab>> = {
  [TEST_PREFAB.poi]: TEST_PREFAB,
};

export type { PoiId, PoiPrefab };
