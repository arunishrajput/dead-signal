import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:staff-quarters (P17, GDD §8.4): the station's families in their quarters. In the POI's frame (`content/pois/staff-quarters.ts`); `placements.ts` lists it.
 */
export const STAFF_QUARTERS_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:staff-quarters',
  listeners: [],
};
