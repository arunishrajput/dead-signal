import type { PoiId, PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';
import { BAZAAR_PREFAB } from './bazaar';
import { DHABA_PREFAB } from './dhaba';
import { MANDIR_PREFAB } from './mandir';
import { TEST_PREFAB } from './test-prefab';

type V3 = readonly [number, number, number];

/**
 * A prefab moved by (dx, dz) in its own frame and listed under another POI: every position,
 * centre and marker shifts; nothing else changes.
 */
function standIn(prefab: PoiPrefab, poi: PoiId, dx: number, dz: number): PoiPrefab {
  const at = (p: V3): [number, number, number] => [p[0] + dx, p[1], p[2] + dz];
  const input: PoiPrefabInput = {
    ...prefab,
    id: `prefab:${poi.slice('poi:'.length)}`,
    poi,
    buildings: prefab.buildings.map((b) => ({ ...b, position: at(b.position) })),
    pieces: prefab.pieces.map((p) => ({ ...p, position: at(p.position) })),
    props: prefab.props.map((p) => ({ ...p, position: at(p.position) })),
    lights: prefab.lights.map((l) => ({ ...l, position: at(l.position) })),
    markers: Object.fromEntries(
      Object.entries(prefab.markers).map(([name, m]) => [name, { ...m, position: at(m.position) }]),
    ),
    hideSpots: prefab.hideSpots.map((h) => ({ ...h, position: at(h.position) })),
    interactables: prefab.interactables.map((h) => ({ ...h, position: at(h.position) })),
    triggers: prefab.triggers.map((t) => ({ ...t, center: at(t.center) })),
    audioZones: prefab.audioZones.map((t) => ({ ...t, center: at(t.center) })),
    colliders: prefab.colliders.map((c) => ({ ...c, center: at(c.center) })),
    decals: prefab.decals.map((d) => ({ ...d, position: at(d.position) })),
  };
  return PoiPrefabSchema.parse(input);
}

/**
 * Every POI's prefab by POI id (P10.2, ARCHITECTURE §10.4): Bhola Dhaba, the bazaar and the
 * Bhairav Mandir (P10.6)
 * and the test prefab (`?level=kit` builds it as `poi:test`), standing in at the PHC.
 */
export const POI_PREFABS: Readonly<Record<PoiId, PoiPrefab>> = {
  [TEST_PREFAB.poi]: TEST_PREFAB,
  [DHABA_PREFAB.poi]: DHABA_PREFAB,
  [BAZAAR_PREFAB.poi]: BAZAAR_PREFAB,
  [MANDIR_PREFAB.poi]: MANDIR_PREFAB,
  // The test prefab stands in at the PHC until P10.6/P15 build the PHC (P10.3: POIs in the open
  // world). Moved 3.5 m west and 11.5 m south so the POI's centre, where `?spawn=phc-hostel` puts
  // the player and the PHC lane ends, is the yard 6.5 m before the house's front (fronts face the
  // lane, the bench clear of its edge) instead of the house's back corner, inside two walls.
  'poi:phc-hostel': standIn(TEST_PREFAB, 'poi:phc-hostel', -3.5, -11.5),
};

export type { PoiId, PoiPrefab };
