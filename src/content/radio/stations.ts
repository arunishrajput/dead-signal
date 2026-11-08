import type { Station } from '../schemas/radio.schema';
import { StationsSchema } from '../schemas/radio.schema';

/**
 * The dial's stations (P11.7). One test station for now, sent from the bazaar (Bisht Radio
 * Service's set): the story's frequencies (1008 kHz, the Signal; the ghost
 * broadcasts from letters and graffiti) arrive with P15.
 */
export const STATIONS: readonly Station[] = StationsSchema.parse([
  {
    id: 'station:test-bazaar',
    freqKhz: 1179,
    poi: 'poi:bazaar',
    // Across the valley: faint at the dhaba (1.1 km) without the antenna, clear facing the bazaar.
    clearM: 300,
    rangeM: 2500,
    programme: { lines: ['line:test-hurry-up', 'line:test-backup'], gapS: 2 },
  },
]);
