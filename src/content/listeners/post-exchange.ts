import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:post-exchange (P16, GDD §8.4): the counter, the sorting room, the operator at the switchboard. In the POI's
 * frame (`content/pois/post-exchange.ts`); `placements.ts` lists it.
 */
export const POST_EXCHANGE_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:post-exchange',
  listeners: [],
};
