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
