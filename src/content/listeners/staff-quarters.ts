import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:staff-quarters (P17.4, GDD §4 Night 5, §8.4): the station's families where
 * the night left them. In the POI's frame (`content/pois/staff-quarters.ts`, not turned: +x east,
 * +z north, y over the pad); `placements.ts` lists it. Lakshmi Pande on her stool before her radio;
 * on the verandahs neighbours on the benches, one asleep on a charpai, one standing; someone asleep
 * in the Ranas' front room, someone at the hand-pump, a woman at the clothesline. **No one in the
 * Negis' quarter:** his mother was at the studio, he was in the PHC. Heads turn to the Pandes'
 * radio (the prefab's `radio` spot).
 *
 * Moving, a shade walks on the verandahs (0.05) and the Pandes' and Ranas' rooms (0.02).
 */
export const STAFF_QUARTERS_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:staff-quarters',
  listeners: [
    // Lakshmi Pande before her radio (the shelf on her north wall).
    ['sit', -6.5, 0.02, 15.35, 0],
    // The Pandes' verandah: one on the bench, one standing by the door.
    ['sit', -3.2, 0.05, 10.8, 180],
    ['stand', -6.4, 0.05, 10.5, 180],
    // The Ranas' verandah: two on the bench, one asleep on the charpai (feet east).
    ['sit', 0.0, 0.05, 8.4, 180],
    ['sit', 0.8, 0.05, 8.4, 180],
    ['lie', 3.6, 0.05, 8.0, 90],
    // Asleep in the Ranas' front room (the cot along the east wall, feet north).
    ['lie', 4.25, 0.02, 11.6, 0],
    // At the hand-pump, facing it.
    ['stand', -8.9, 0, 9.55, 0],
    // At the clothesline behind the row.
    ['stand', -13.4, 0, 22.15, 0],
  ],
  floors: [
    { x0: -16.885, z0: 12.2, x1: -9.425, z1: 13.685, y: 0.05 },
    { x0: -8.425, z0: 9.8, x1: -2.195, z1: 11.285, y: 0.05 },
    { x0: -1.195, z0: 7.4, x1: 5.035, z1: 8.885, y: 0.05 },
    { x0: -8.31, z0: 11.4, x1: -2.31, z1: 16.4, y: 0.02 },
    { x0: -1.08, z0: 9.0, x1: 4.92, z1: 14.0, y: 0.02 },
  ],
};
