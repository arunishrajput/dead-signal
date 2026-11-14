import type { BroadcastDef } from '../schemas/narrative.schema';
import { BroadcastDefSchema } from '../schemas/narrative.schema';

/**
 * The Midnight Broadcasts (P15.5, GDD §4): the Vetala in Sharda's voice opens Aadhi Raat ki
 * Chitthiyan and reads the night's names, the player's own among them (cover your ears), the last
 * the one that matters (Night 1 "Bhola Prasad Joshi", Night 3 "Dinesh Rawat"). The skeleton's
 * spacing fits the placeholder lines; P16–P17 time them to the recordings.
 */
const night = (n: 1 | 2 | 3 | 4 | 5): unknown => ({
  night: n,
  lengthS: 46,
  lines: [
    { at: 0, line: `line:n${n}-broadcast-intro` },
    { at: 8, line: `line:n${n}-broadcast-name-1` },
    { at: 14, line: `line:n${n}-broadcast-name-2` },
    { at: 20, line: 'line:broadcast-name-vikram', ownName: true },
    { at: 26, line: `line:n${n}-broadcast-name-3` },
    { at: 32, line: `line:n${n}-broadcast-name-4` },
    { at: 39, line: `line:n${n}-broadcast-outro` },
  ],
});

export const BROADCASTS: readonly BroadcastDef[] = BroadcastDefSchema.array().parse([
  night(1),
  night(2),
  night(3),
  night(4),
  night(5),
]);
