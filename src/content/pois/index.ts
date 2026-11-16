import type { PoiId, PoiPrefab } from '../schemas/prefab.schema';
import { BARRICADE_PREFAB } from './barricade';
import { BAZAAR_PREFAB } from './bazaar';
import { BUS_STAND_PREFAB } from './bus-stand';
import { DEEP_STHAAN_PREFABS } from './deep-sthaan';
import { DHABA_PREFAB } from './dhaba';
import { MANDIR_PREFAB } from './mandir';
import { PHC_HOSTEL_PREFAB } from './phc-hostel';
import { POST_EXCHANGE_PREFAB } from './post-exchange';
import { RELAY_STATION_PREFAB } from './relay-station';
import { SHORTCUT_PREFAB } from './shortcut';
import { TALKIES_PREFAB } from './talkies';
import { TEST_PREFAB } from './test-prefab';

/**
 * Every POI's prefab by POI id (P10.2, ARCHITECTURE §10.4): Bhola Dhaba, the bazaar and the
 * Bhairav Mandir (P10.6), the Deep Sthaan shrines (P12.4), P16's Talkies, bus stand, Post Office &
 * Exchange and PHC & hostel, and the test prefab, which only `?level=kit` builds (as `poi:test`,
 * not a layout POI). P16.1's barricade and P16.3's relay gate too. POIs without a prefab (the
 * haveli, Kaal Ghat) aren't built.
 */
export const POI_PREFABS: Readonly<Record<PoiId, PoiPrefab>> = {
  [TEST_PREFAB.poi]: TEST_PREFAB,
  [DHABA_PREFAB.poi]: DHABA_PREFAB,
  [BAZAAR_PREFAB.poi]: BAZAAR_PREFAB,
  [MANDIR_PREFAB.poi]: MANDIR_PREFAB,
  [BARRICADE_PREFAB.poi]: BARRICADE_PREFAB,
  [RELAY_STATION_PREFAB.poi]: RELAY_STATION_PREFAB,
  [SHORTCUT_PREFAB.poi]: SHORTCUT_PREFAB,
  // P16: stubs until their briefs fill them (P16-T2, P16-T4, P16-T5).
  [TALKIES_PREFAB.poi]: TALKIES_PREFAB,
  [BUS_STAND_PREFAB.poi]: BUS_STAND_PREFAB,
  [POST_EXCHANGE_PREFAB.poi]: POST_EXCHANGE_PREFAB,
  [PHC_HOSTEL_PREFAB.poi]: PHC_HOSTEL_PREFAB,
  ...Object.fromEntries(DEEP_STHAAN_PREFABS.map((p) => [p.poi, p])),
};

export type { PoiId, PoiPrefab };
