import type { TaleDef } from '../schemas/narrative.schema';
import { TalesSchema } from '../schemas/narrative.schema';

/**
 * The 25 tales (GDD §10, *Kahaniyan*, after Baital Pachisi): 12 ghost broadcasts, 5 cassette
 * tapes, 5 letters, 3 readings in the world (P16.0 reconciled them with the voice script). A voiced
 * tale's `lines` are its fragment and the Vetala's question; `poi` is where it's found and
 * `chapter` the night it can first be. Who tells it and its title are the journal's strings
 * (`en.journal.tales`). Collecting one restores that person's name to Ending C's memorial; all 25
 * open the silence (GDD §5). P16 places tales 1–10, P17 the rest.
 */
const voiced = (slug: string): string[] => [`line:${slug}-1`, `line:${slug}-2`];

export const TALES: readonly TaleDef[] = TalesSchema.parse([
  // The Prologue: Gurnam's cassette in his truck's cab.
  {
    id: 'tale:01',
    number: 1,
    source: 'tape',
    chapter: 'prologue',
    poi: 'poi:dhaba',
    lines: voiced('prologue-tale-gurnam'),
  },
  // Night 1: the bazaar and the Talkies.
  {
    id: 'tale:02',
    number: 2,
    source: 'broadcast',
    chapter: 'n1',
    poi: 'poi:bazaar',
    lines: voiced('n1-tale-tailor'),
  },
  {
    id: 'tale:03',
    number: 3,
    source: 'broadcast',
    chapter: 'n1',
    poi: 'poi:talkies',
    lines: voiced('n1-tale-projectionist'),
  },
  {
    id: 'tale:04',
    number: 4,
    source: 'broadcast',
    chapter: 'n1',
    poi: 'poi:bazaar',
    lines: voiced('n1-tale-tea-boy'),
  },
  // Night 2: the post office, the PHC and the hostel, the bus stand.
  {
    id: 'tale:05',
    number: 5,
    source: 'broadcast',
    chapter: 'n2',
    poi: 'poi:post-exchange',
    lines: voiced('n2-tale-postmaster'),
  },
  { id: 'tale:06', number: 6, source: 'letter', chapter: 'n2', poi: 'poi:post-exchange' },
  {
    id: 'tale:07',
    number: 7,
    source: 'broadcast',
    chapter: 'n2',
    poi: 'poi:phc-hostel',
    lines: voiced('n2-tale-teacher'),
  },
  {
    id: 'tale:08',
    number: 8,
    source: 'broadcast',
    chapter: 'n2',
    poi: 'poi:phc-hostel',
    lines: voiced('n2-tale-nurse'),
  },
  {
    id: 'tale:09',
    number: 9,
    source: 'broadcast',
    chapter: 'n2',
    poi: 'poi:bus-stand',
    lines: voiced('n2-tale-conductor'),
  },
  // Night 1 again: Bisht's cassette in his radio shop.
  {
    id: 'tale:10',
    number: 10,
    source: 'tape',
    chapter: 'n1',
    poi: 'poi:bazaar',
    lines: voiced('n1-tale-repairman'),
  },
  // Night 3: the haveli and the baoli.
  {
    id: 'tale:11',
    number: 11,
    source: 'tape',
    chapter: 'n3',
    poi: 'poi:haveli',
    lines: voiced('n3-tale-cook'),
  },
  { id: 'tale:12', number: 12, source: 'letter', chapter: 'n3', poi: 'poi:haveli' },
  { id: 'tale:13', number: 13, source: 'world', chapter: 'n3', poi: 'poi:haveli' },
  {
    id: 'tale:14',
    number: 14,
    source: 'broadcast',
    chapter: 'n3',
    poi: 'poi:baoli',
    lines: voiced('n3-tale-washerwoman'),
  },
  {
    id: 'tale:15',
    number: 15,
    source: 'tape',
    chapter: 'n3',
    poi: 'poi:bazaar',
    lines: voiced('n3-tale-bride'),
  },
  // Night 4: Kaal Ghat, the mandir, the river.
  {
    id: 'tale:16',
    number: 16,
    source: 'broadcast',
    chapter: 'n4',
    poi: 'poi:kaal-ghat',
    lines: voiced('n4-tale-pyre-keeper'),
  },
  {
    id: 'tale:17',
    number: 17,
    source: 'broadcast',
    chapter: 'n4',
    poi: 'poi:mandir',
    lines: voiced('n4-tale-bell-ringer'),
  },
  { id: 'tale:18', number: 18, source: 'letter', chapter: 'n4', poi: 'poi:iron-bridge' },
  {
    id: 'tale:19',
    number: 19,
    source: 'broadcast',
    chapter: 'n4',
    poi: 'poi:kaal-ghat',
    lines: voiced('n4-tale-counting-girl'),
  },
  // Night 5: the staff quarters and the relay station.
  { id: 'tale:20', number: 20, source: 'letter', chapter: 'n5', poi: 'poi:staff-quarters' },
  {
    id: 'tale:21',
    number: 21,
    source: 'tape',
    chapter: 'n5',
    poi: 'poi:relay-station',
    lines: voiced('n5-tale-engineer'),
  },
  { id: 'tale:22', number: 22, source: 'letter', chapter: 'n5', poi: 'poi:relay-station' },
  { id: 'tale:23', number: 23, source: 'world', chapter: 'n5', poi: 'poi:relay-station' },
  { id: 'tale:24', number: 24, source: 'world', chapter: 'n5', poi: 'poi:staff-quarters' },
  {
    id: 'tale:25',
    number: 25,
    source: 'broadcast',
    chapter: 'n5',
    poi: 'poi:relay-station',
    lines: voiced('n5-tale-king'),
  },
]);

export const TALE_COUNT = TALES.length;
