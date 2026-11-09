import type { PoiId, PoiPrefab } from '../schemas/prefab.schema';
import { BAZAAR_PREFAB } from './bazaar';
import { DEEP_STHAAN_PREFABS } from './deep-sthaan';
import { DHABA_PREFAB } from './dhaba';
import { MANDIR_PREFAB } from './mandir';
import { TEST_PREFAB } from './test-prefab';

/**
 * Every POI's prefab by POI id (P10.2, ARCHITECTURE §10.4): Bhola Dhaba, the bazaar and the
 * Bhairav Mandir (P10.6), the Deep Sthaan shrines (P12.4), and the test prefab, which only `?level=kit` builds (as `poi:test`, not
 * a layout POI). POIs without a prefab (the PHC, until P15) aren't built.
 */
export const POI_PREFABS: Readonly<Record<PoiId, PoiPrefab>> = {
  [TEST_PREFAB.poi]: TEST_PREFAB,
  [DHABA_PREFAB.poi]: DHABA_PREFAB,
  [BAZAAR_PREFAB.poi]: BAZAAR_PREFAB,
  [MANDIR_PREFAB.poi]: MANDIR_PREFAB,
  ...Object.fromEntries(DEEP_STHAAN_PREFABS.map((p) => [p.poi, p])),
};

export type { PoiId, PoiPrefab };
