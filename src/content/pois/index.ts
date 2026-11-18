import type { PoiId, PoiPrefab } from '../schemas/prefab.schema';
import { BAOLI_PREFAB } from './baoli';
import { BARRICADE_PREFAB } from './barricade';
import { BAZAAR_PREFAB } from './bazaar';
import { BUS_STAND_PREFAB } from './bus-stand';
import { DEEP_STHAAN_PREFABS } from './deep-sthaan';
import { DHABA_PREFAB } from './dhaba';
import { HAVELI_PREFAB } from './haveli';
import { IRON_BRIDGE_PREFAB } from './iron-bridge';
import { KAAL_GHAT_PREFAB } from './kaal-ghat';
import { MANDIR_PREFAB } from './mandir';
import { PHC_HOSTEL_PREFAB } from './phc-hostel';
import { POST_EXCHANGE_PREFAB } from './post-exchange';
import { RELAY_STATION_PREFAB } from './relay-station';
import { SHORTCUT_PREFAB } from './shortcut';
import { STAFF_QUARTERS_PREFAB } from './staff-quarters';
import { TALKIES_PREFAB } from './talkies';
import { TEST_PREFAB } from './test-prefab';

/**
 * Every POI's prefab by POI id (P10.2, ARCHITECTURE §10.4): Bhola Dhaba, the bazaar and the
 * Bhairav Mandir (P10.6), the Deep Sthaan shrines (P12.4), P16's Talkies, bus stand, Post Office &
 * Exchange and PHC & hostel, and the test prefab, which only `?level=kit` builds (as `poi:test`,
 * not a layout POI). P16.1's barricade and P16.3's relay gate too; P17's haveli and baoli, Kaal
 * Ghat and the iron bridge, the staff quarters (the relay station grows from the gate's prefab).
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
  // P17: stubs until their briefs fill them (P17-T1, P17-T2, P17-T3).
  [HAVELI_PREFAB.poi]: HAVELI_PREFAB,
  [BAOLI_PREFAB.poi]: BAOLI_PREFAB,
  [KAAL_GHAT_PREFAB.poi]: KAAL_GHAT_PREFAB,
  [IRON_BRIDGE_PREFAB.poi]: IRON_BRIDGE_PREFAB,
  [STAFF_QUARTERS_PREFAB.poi]: STAFF_QUARTERS_PREFAB,
  ...Object.fromEntries(DEEP_STHAAN_PREFABS.map((p) => [p.poi, p])),
};

export type { PoiId, PoiPrefab };
