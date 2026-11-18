import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:relay-station (P17, GDD §8.4): the night shift at their desks and the transmitter. In the POI's frame (`content/pois/relay-station.ts`); `placements.ts` lists it.
 */
export const RELAY_STATION_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:relay-station',
  listeners: [],
};
