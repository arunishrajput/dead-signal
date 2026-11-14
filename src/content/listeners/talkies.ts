import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:talkies (P16, GDD §8.4): the cinema's seats (the audience of the last show), the lobby. In the POI's
 * frame (`content/pois/talkies.ts`); `placements.ts` lists it.
 */
export const TALKIES_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:talkies',
  listeners: [],
};
