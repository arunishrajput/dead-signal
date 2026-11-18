import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:kaal-ghat (P17, GDD §8.4): the pyre keepers and mourners at the ghat. In the POI's frame (`content/pois/kaal-ghat.ts`); `placements.ts` lists it.
 */
export const KAAL_GHAT_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:kaal-ghat',
  listeners: [],
};
