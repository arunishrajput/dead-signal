import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:haveli (P17.1, GDD §8.4): the household as the names found them in 1986. In
 * the POI's frame (`content/pois/haveli.ts`, not turned: +x east, +z north, y over the pad);
 * `placements.ts` lists it. Dhan Singh the watchman on his stool inside the gate; in the servants'
 * room one lying on a charpai and one sitting on another's edge, a third out in the outer court by
 * their door; two men in the baithak, one on the takht under the portraits, one standing before
 * them; the cook on her stool at the chulha; women of the zenana in the inner court (two on the
 * bench, one standing), one before Kamini's door (not in her room) and one at the kitchen's door.
 * Nobody in the prayer room or in Dinesh's room; nobody upstairs. Heads turn to the transistors
 * (the servants', the men's in the baithak, Dinesh's upstairs).
 *
 * Moving, a shade walks on the highest floor under it: the inner court's gallery and the upper
 * rooms over it (Dinesh's, the far room) at 3.4 m, so shades come up to a player there; it stops
 * short of the outer court's verandah and the baithak (whose men would be lifted onto the room over
 * it), and everyone starts outside it (the women stand south of the gallery's line).
 */
export const HAVELI_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:haveli',
  listeners: [
    // The watchman on his stool by the passage's south wall, facing across it.
    ['sit', 11.8, 0.02, 1.0, 0],
    // The servants' room: one lying on the west charpai (feet east), one sitting on the east one's
    // edge facing the door; one outside their door in the outer court.
    ['lie', 14.6, 0.02, -3.3, 90],
    ['sit', 19.4, 0.02, -2.95, 0],
    ['stand', 16.2, 0.02, 1.5, 20],
    // The baithak: on the takht with his back to the bolster; standing before the portraits.
    ['sit', 15.0, 0.02, 15.25, 180],
    ['stand', 20.6, 0.02, 13.4, 0],
    // The cook on her stool at the chulha.
    ['sit', 25.0, 0.02, -3.25, 180],
    // The inner court: two on the bench, one standing; before Kamini's door; at the kitchen's door.
    ['sit', 31.1, 0.02, 8.4, 180],
    ['sit', 31.9, 0.02, 8.4, 180],
    ['stand', 28.0, 0.02, 4.5, 90],
    ['stand', 25.0, 0.02, 9.15, 0],
    ['stand', 25.25, 0.02, 0.75, 180],
  ],
  floors: [
    // The inner court's gallery and the upper rooms over it (the gallery's floor, the first floor).
    { x0: 23.3, z0: 9.35, x1: 35.75, z1: 17, y: 3.4 },
  ],
};
