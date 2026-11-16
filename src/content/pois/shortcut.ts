import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The forest shortcut's clearing (P16.3, GDD §4 Night 1): a woodcutter's clearing in the deodars
 * between two switchbacks of the relay's service road, where the way down from the chained gate cuts
 * through. Night 1's first Chudail comes down the slope behind him here, and the woodpile is where he
 * learns to hide (`sequence:n1.chudail`).
 *
 * **Frame:** the POI's (unturned: local = world axes; +z is up the slope, toward the ridge).
 */
const input: PoiPrefabInput = {
  id: 'prefab:shortcut',
  poi: 'poi:shortcut',
  props: [
    {
      id: 'woodpile',
      asset: 'mdl/woodpile-01',
      position: [1.5, 0, -1],
      yawDeg: 90,
      box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
    },
    { asset: 'mdl/stump-01', position: [-2.4, 0, 1.6] },
    { asset: 'mdl/log-01', position: [-1.2, 0, -3.4], yawDeg: 40 },
    { asset: 'mdl/log-01', position: [3.8, 0, 2.2], yawDeg: 105, scale: 0.8 },
  ],
  // Crouched on the downhill side: the pile between him and the slope she comes down.
  hideSpots: [{ id: 'woodpile', kind: 'woodpile', position: [1.5, 0, -1], yawDeg: 180 }],
  markers: {
    // Where she comes down from, up the slope; where the cry comes from, off in the trees.
    chudail: { position: [0, 0, 22] },
    cry: { position: [-14, 0, -6] },
  },
};

export const SHORTCUT_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
