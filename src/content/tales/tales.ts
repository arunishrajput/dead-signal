import type { TaleDef } from '../schemas/narrative.schema';
import { TalesSchema } from '../schemas/narrative.schema';

/**
 * The 25 tales (GDD §10, *Kahaniyan*, after Baital Pachisi): 12 ghost broadcasts, 5 cassette
 * tapes, 5 letters, 3 found in the world. Where each is found is P16–P17's; who tells it and its
 * title are the journal's strings (`en.journal.tales`). Collecting one restores that person's
 * name to Ending C's memorial; all 25 open the silence (GDD §5).
 */
export const TALES: readonly TaleDef[] = TalesSchema.parse([
  { id: 'tale:01', number: 1, source: 'broadcast', chapter: 'prologue' },
  { id: 'tale:02', number: 2, source: 'broadcast', chapter: 'n1' },
  { id: 'tale:03', number: 3, source: 'tape', chapter: 'n1' },
  { id: 'tale:04', number: 4, source: 'broadcast', chapter: 'n1' },
  { id: 'tale:05', number: 5, source: 'letter', chapter: 'n2' },
  { id: 'tale:06', number: 6, source: 'broadcast', chapter: 'n2' },
  { id: 'tale:07', number: 7, source: 'broadcast', chapter: 'n2' },
  { id: 'tale:08', number: 8, source: 'letter', chapter: 'n2' },
  { id: 'tale:09', number: 9, source: 'letter', chapter: 'n2' },
  { id: 'tale:10', number: 10, source: 'world', chapter: 'n1' },
  { id: 'tale:11', number: 11, source: 'tape', chapter: 'n3' },
  { id: 'tale:12', number: 12, source: 'letter', chapter: 'n3' },
  { id: 'tale:13', number: 13, source: 'world', chapter: 'n3' },
  { id: 'tale:14', number: 14, source: 'broadcast', chapter: 'n3' },
  { id: 'tale:15', number: 15, source: 'broadcast', chapter: 'n3' },
  { id: 'tale:16', number: 16, source: 'broadcast', chapter: 'n4' },
  { id: 'tale:17', number: 17, source: 'tape', chapter: 'n4' },
  { id: 'tale:18', number: 18, source: 'broadcast', chapter: 'n4' },
  { id: 'tale:19', number: 19, source: 'letter', chapter: 'n4' },
  { id: 'tale:20', number: 20, source: 'tape', chapter: 'n5' },
  { id: 'tale:21', number: 21, source: 'broadcast', chapter: 'n5' },
  { id: 'tale:22', number: 22, source: 'broadcast', chapter: 'n5' },
  { id: 'tale:23', number: 23, source: 'tape', chapter: 'n5' },
  { id: 'tale:24', number: 24, source: 'world', chapter: 'n5' },
  { id: 'tale:25', number: 25, source: 'broadcast', chapter: 'n5' },
]);

export const TALE_COUNT = TALES.length;
