import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:baoli (P17, GDD §8.4): those at the stepwell that night. In the POI's frame (`content/pois/baoli.ts`); `placements.ts` lists it.
 */
export const BAOLI_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:baoli',
  listeners: [],
};
