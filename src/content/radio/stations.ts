import { RIDDLES } from '../narrative/riddles';
import type { Station } from '../schemas/radio.schema';
import { StationsSchema } from '../schemas/radio.schema';

/**
 * The dial's stations (P11.7; P15.6's ghost broadcasts). Ghost broadcasts (GDD §10) are 1986's
 * voices on frequencies found in letters and graffiti, heard near where they were sent and only
 * in their hours; heard through once, each gives its tale. The register loop (GDD §10) is Sharda
 * reading the 1,913 names on a hidden frequency from the dead tower, a raised antenna only, with
 * the gap where Vikram Negi should be. P16–P17 add the rest of the tales' broadcasts.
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
  {
    id: 'station:register',
    freqKhz: 1413,
    poi: 'poi:relay-station',
    clearM: 200,
    rangeM: 2600,
    antennaOnly: true,
    programme: {
      lines: [
        'line:register-1',
        'line:register-2',
        'line:register-3',
        'line:register-4',
        'line:register-5',
        'line:register-6',
        'line:register-7',
        'line:register-8',
      ],
      gapS: 1.5,
    },
    when: { night: { min: 1 } },
  },
  // The dead station's ident in the Prologue's evening (P16.1, the radio tutorial): Jan Vani's
  // Kalaghat relay on 1008, heard everywhere in the valley, as if nothing had happened.
  {
    id: 'station:jan-vani-ident',
    freqKhz: 1008,
    poi: 'poi:relay-station',
    clearM: 2200,
    rangeM: 3200,
    programme: { lines: ['line:prologue-announcer-ident'], gapS: 6 },
    when: { chapter: 'prologue' },
  },
  // The tailor, from the bazaar's row of shut shops (tale 2).
  {
    id: 'station:ghost-tailor',
    freqKhz: 1287,
    poi: 'poi:bazaar',
    offsetM: [-16, 8],
    clearM: 12,
    rangeM: 70,
    programme: { lines: ['line:n1-tale-tailor-1', 'line:n1-tale-tailor-2'], gapS: 1 },
    when: { all: [{ night: { min: 1 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:02',
  },
  // The tea-seller's boy, at the chowk's stall (tale 4).
  {
    id: 'station:ghost-tea',
    freqKhz: 711,
    poi: 'poi:bazaar',
    offsetM: [6, -10],
    clearM: 10,
    rangeM: 60,
    programme: { lines: ['line:n1-tale-tea-boy-1', 'line:n1-tale-tea-boy-2'], gapS: 1 },
    when: { all: [{ night: { min: 1 } }, { time: { from: '21:00', until: '03:00' } }] },
    tale: 'tale:04',
  },
  // P16.2, P16.7: the rest of tales 1–10's ghost broadcasts, each near where it was sent, in its
  // hours. The projectionist, from the Talkies' projection room (tale 3).
  {
    id: 'station:ghost-projectionist',
    freqKhz: 1035,
    poi: 'poi:talkies',
    clearM: 16,
    rangeM: 75,
    programme: { lines: ['line:n1-tale-projectionist-1', 'line:n1-tale-projectionist-2'], gapS: 1 },
    when: { all: [{ night: { min: 1 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:03',
  },
  // Night 2's: the postmaster at the post office (tale 5), the nurse in the PHC's ward (tale 8),
  // the schoolteacher at the hostel's bell tower (tale 7), the conductor at the bus stand (tale 9).
  {
    id: 'station:ghost-postmaster',
    freqKhz: 1197,
    poi: 'poi:post-exchange',
    clearM: 16,
    rangeM: 75,
    programme: { lines: ['line:n2-tale-postmaster-1', 'line:n2-tale-postmaster-2'], gapS: 1 },
    when: { all: [{ night: { min: 2 } }, { time: { from: '19:30', until: '04:00' } }] },
    tale: 'tale:05',
  },
  {
    id: 'station:ghost-nurse',
    freqKhz: 1458,
    poi: 'poi:phc-hostel',
    clearM: 22,
    rangeM: 90,
    programme: { lines: ['line:n2-tale-nurse-1', 'line:n2-tale-nurse-2'], gapS: 1 },
    when: { all: [{ night: { min: 2 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:08',
  },
  {
    id: 'station:ghost-teacher',
    freqKhz: 1494,
    poi: 'poi:phc-hostel',
    clearM: 22,
    rangeM: 90,
    programme: { lines: ['line:n2-tale-teacher-1', 'line:n2-tale-teacher-2'], gapS: 1 },
    when: { all: [{ night: { min: 2 } }, { time: { from: '21:00', until: '03:00' } }] },
    tale: 'tale:07',
  },
  {
    id: 'station:ghost-conductor',
    freqKhz: 963,
    poi: 'poi:bus-stand',
    clearM: 16,
    rangeM: 75,
    programme: { lines: ['line:n2-tale-conductor-1', 'line:n2-tale-conductor-2'], gapS: 1 },
    when: { all: [{ night: { min: 2 } }, { time: { from: '20:30', until: '04:00' } }] },
    tale: 'tale:09',
  },
  // Night 3's (P17.1): the washerwoman at the baoli (tale 14), and at the baoli's floor, once the
  // water is out, Sharda's lullaby with its rule (GDD §2.4 rule 3; its frequency scratched in the
  // stone there). Heard through, the lullaby sets `flag:n3.lullaby-heard`.
  {
    id: 'station:ghost-washerwoman',
    freqKhz: 1251,
    poi: 'poi:baoli',
    clearM: 14,
    rangeM: 60,
    programme: { lines: ['line:n3-tale-washerwoman-1', 'line:n3-tale-washerwoman-2'], gapS: 1 },
    when: { all: [{ night: { min: 3 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:14',
  },
  {
    id: 'station:lullaby',
    freqKhz: 1170,
    poi: 'poi:baoli',
    clearM: 3,
    rangeM: 8,
    programme: { lines: ['line:n3-lullaby-1', 'line:n3-lullaby-2'], gapS: 2 },
    when: { flag: 'flag:n3.valve-3' },
    flag: 'flag:n3.lullaby-heard',
  },
  // Night 4's (P17.2–P17.3): the pyre keeper at Kaal Ghat (tale 16), the bell-ringer at the
  // Bhairav Mandir (tale 17), and, once he has walked 1986, the girl who counted the names, on the
  // bazaar's street where the boy passed her house (tale 19).
  {
    id: 'station:ghost-pyre-keeper',
    freqKhz: 1305,
    poi: 'poi:kaal-ghat',
    clearM: 18,
    rangeM: 80,
    programme: {
      lines: ['line:n4-tale-pyre-keeper-1', 'line:n4-tale-pyre-keeper-2'],
      gapS: 1,
    },
    when: { all: [{ night: { min: 4 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:16',
  },
  {
    id: 'station:ghost-bell-ringer',
    freqKhz: 1269,
    poi: 'poi:mandir',
    clearM: 16,
    rangeM: 75,
    programme: {
      lines: ['line:n4-tale-bell-ringer-1', 'line:n4-tale-bell-ringer-2'],
      gapS: 1,
    },
    when: { all: [{ night: { min: 4 } }, { time: { from: '20:00', until: '04:00' } }] },
    tale: 'tale:17',
  },
  {
    id: 'station:ghost-counting-girl',
    freqKhz: 1440,
    poi: 'poi:bazaar',
    offsetM: [-8, 30],
    clearM: 12,
    rangeM: 60,
    programme: {
      lines: ['line:n4-tale-counting-girl-1', 'line:n4-tale-counting-girl-2'],
      gapS: 1,
    },
    when: { flag: 'flag:n4.memory-done' },
    tale: 'tale:19',
  },
  // Night 5's (P17.4): in the studio, Sharda on Aadhi Raat in 1985 telling the whole town a
  // children's story: the king who did not answer (tale 25, the silence's rule, GDD §2.4 rule 5).
  {
    id: 'station:ghost-king',
    freqKhz: 1386,
    poi: 'poi:relay-station',
    // The studio (brief P17-T3's `studio` marker; the station unturned).
    offsetM: [11, 4],
    clearM: 10,
    rangeM: 45,
    programme: { lines: ['line:n5-tale-king-1', 'line:n5-tale-king-2'], gapS: 1.5 },
    when: { all: [{ night: { min: 5 } }, { time: { from: '19:00', until: '04:00' } }] },
    tale: 'tale:25',
  },
  // A beacon for the triangulation test (P15.6): on the air only with its test flag.
  {
    id: 'station:test-beacon',
    freqKhz: 1530,
    poi: 'poi:terraces',
    offsetM: [40, 25],
    clearM: 20,
    rangeM: 1600,
    antennaOnly: true,
    programme: { lines: ['line:test-backup'], gapS: 3 },
    when: { flag: 'flag:test.beacon' },
  },
  // The riddles' words (P15.7, GDD §4.1): ghost voices on their channels, everywhere alike, only
  // while the night's riddle is open.
  ...RIDDLES.flatMap((r) =>
    r.words.map((w) => ({
      id: `station:word-n${r.night}-${w.word}`,
      freqKhz: w.khz,
      clearM: 0,
      rangeM: 1,
      programme: { lines: [w.line], gapS: 1.5 },
      when: { flag: `flag:n${r.night}.riddle-open` },
    })),
  ),
]);
