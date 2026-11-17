import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:phc-hostel (P16.5, GDD §8.4, §14): where the cholera ward's last night left
 * them. In the POI's frame (`content/pois/phc-hostel.ts`, not turned: +x east, +z north, y over
 * the pad); `placements.ts` lists it. Patients lie on five of the ward's nine beds (mattresses
 * 0.53 up: a lying shade rests 0.5 over its y), the nurse stands by the empty saline crates, the
 * doctor sits at his desk, the compounder behind the dispensary's counter; on the verandah the
 * sick wait on the benches and one lies on a charpai with someone beside it. In the hostel the
 * warden stands in the dormitory and a teacher sits on a cot; the classroom is left empty, and no
 * child is a shade (the slippers carry them). Heads turn to the radio on the nurse's table and the
 * one on a dormitory trunk.
 *
 * Moving, a shade walks on the highest floor under it: the PHC's rooms (0.02), the verandah
 * (0.05) and the dormitory (3.2, over the whole hostel: why nobody waits in the classroom below).
 */
export const PHC_HOSTEL_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:phc-hostel',
  listeners: [
    // The ward: beds' middles (front row feet north, back row feet south).
    ['lie', -26.6, 0.05, 7.64, 0],
    ['lie', -22.6, 0.05, 7.64, 0],
    ['lie', -24.6, 0.05, 11.36, 180],
    ['lie', -22.6, 0.05, 11.36, 180],
    ['lie', -18.6, 0.05, 11.36, 180],
    // The nurse by the crates in the door's corner.
    ['stand', -17.75, 0.02, 8.05, 135],
    // The doctor on his stool behind the desk, facing the door.
    ['sit', -11.25, 0.02, 11.65, 180],
    // The compounder behind the counter window.
    ['stand', -7.9, 0.02, 7.85, 180],
    // The verandah: two on the ward's bench, one on the records room's, one on the charpai (feet
    // east) with someone standing by it.
    ['sit', -25.0, 0.05, 6.1, 180],
    ['sit', -24.2, 0.05, 6.1, 180],
    ['sit', -14.35, 0.05, 6.1, 180],
    ['lie', -21.5, 0.05, 5.0, 90],
    ['stand', -21.4, 0.05, 4.35, 0],
    // The hostel's dormitory: the warden at the aisle's far end facing the stair door (clear of the
    // `dormitory` marker by it), a teacher on a cot's foot.
    ['stand', -22.9, 3.2, -10.0, 90],
    ['sit', -20.8, 3.2, -8.2, 180],
  ],
  floors: [
    // The PHC's four rooms (walls between them only 0.23 m), the verandah, the dormitory.
    { x0: -27.69, z0: 6.5, x1: -6, z1: 12.5, y: 0.02 },
    { x0: -27.92, z0: 4.0, x1: -5.77, z1: 6.385, y: 0.05 },
    { x0: -24, z0: -13.5, x1: -12, z1: -6.5, y: 3.2 },
  ],
};
