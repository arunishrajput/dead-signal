import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:phc-hostel (P16, GDD §8.4): the ward's beds, the dormitory, the classroom. In the POI's
 * frame (`content/pois/phc-hostel.ts`); `placements.ts` lists it.
 */
export const PHC_HOSTEL_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:phc-hostel',
  listeners: [],
};
