import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:bus-stand (P16, GDD §8.4): the last bus down (the passengers in their seats), the shelter. In the POI's
 * frame (`content/pois/bus-stand.ts`); `placements.ts` lists it.
 */
export const BUS_STAND_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:bus-stand',
  listeners: [],
};
