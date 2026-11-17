import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The landslide barricade on the old highway east of the junction (P16.1, GDD §4 "Sanket"): where
 * the drive ends and the story starts. The station's jeep, dead on the road short of a roadworks
 * barricade (`मार्ग बंद · ROAD CLOSED`); beyond it the slip from the cut above the road: boulders,
 * rocks and a fallen trunk over the uphill half, the downhill shoulder still passable on foot (Night
 * 1 walks on into the valley).
 *
 * **Frame:** the POI's origin is the new game's spawn on the road (the layout's position; no pad:
 * it's the road's own surface), turned by the layout's `yawDeg` so local +z runs along the road
 * toward the valley; the slip came down on local −x, the cut's side, and the downhill shoulder
 * (+x) is open. The jeep stands on the player's left, nose to the barricade; the dhaba is behind,
 * 130 m back toward the junction.
 */
const input: PoiPrefabInput = {
  id: 'prefab:barricade',
  poi: 'poi:barricade',
  // Seen from the junction 130 m off it would cost seven draws for a speck (P16).
  shellM: 90,
  props: [
    // The jeep, its driver's door (the right: Indian roads drive on the left) by the spawn.
    {
      id: 'jeep',
      asset: 'mdl/jeep-01',
      position: [-1.3, 0, 0.4],
      box: { center: [0, 0.95, 0], half: [0.85, 0.95, 2] },
    },
    // Two barricades across the road, facing the way the jeep came; a gap on the downhill side.
    {
      id: 'barricade-a',
      asset: 'mdl/barricade-01',
      position: [-2.3, 0, 6.6],
      yawDeg: 180,
      box: { center: [0, 0.55, 0], half: [1, 0.55, 0.25] },
    },
    {
      id: 'barricade-b',
      asset: 'mdl/barricade-01',
      position: [0.4, 0, 6.9],
      yawDeg: 172,
      box: { center: [0, 0.55, 0], half: [1, 0.55, 0.25] },
    },
    // The slip: boulders and rocks down from the cut over the uphill half, a deodar across them.
    { asset: 'mdl/boulder-01', position: [-3.6, 0, 9.4], yawDeg: 30, scale: 1.2 },
    { asset: 'mdl/boulder-01', position: [-1.7, 0, 10.8], yawDeg: 110, scale: 0.9 },
    { asset: 'mdl/boulder-01', position: [-4.4, 0, 12.6], yawDeg: 200, scale: 1.6 },
    { asset: 'mdl/rock-01', position: [-0.4, 0, 9.6], yawDeg: 15, collider: 'none' },
    { asset: 'mdl/rock-01', position: [0.6, 0, 11.4], yawDeg: 140, scale: 0.8, collider: 'none' },
    { asset: 'mdl/rock-01', position: [-2.6, 0, 14.2], yawDeg: 75, scale: 1.3, collider: 'none' },
    { asset: 'mdl/log-01', position: [-2.2, 0.35, 13.2], yawDeg: 70, scale: 1.4 },
  ],
  // P16.1, P16.7: his monitoring log on the jeep's bonnet, where he left it.
  items: [
    { id: 'vikram-log', document: 'doc:vikram-log', position: [-1.3, 1.33, 1.7], yawDeg: 15 },
  ],
  decals: [
    // The closure's notice nailed across the first barricade's board.
    {
      id: 'closed',
      kind: 'board',
      position: [-2.3, 0.92, 6.56],
      yawDeg: 180,
      sizeM: [1.3, 0.26],
      paint: '#e9e2c6',
      lines: [
        { text: 'मार्ग बंद · भूस्खलन', size: 0.5 },
        { text: 'ROAD CLOSED · LANDSLIDE', size: 0.3 },
      ],
    },
  ],
};

export const BARRICADE_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
