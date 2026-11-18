import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:haveli (P17, GDD §8.4): the haveli's servants and household where they heard their names. In the POI's frame (`content/pois/haveli.ts`); `placements.ts` lists it.
 */
export const HAVELI_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:haveli',
  listeners: [],
};
