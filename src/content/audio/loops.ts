import type { SoundLoop } from '../schemas/sound-loop.schema';
import { SoundLoopsSchema } from '../schemas/sound-loop.schema';

/**
 * Sounds that loop at places while the story says so (P16.1, `game/narrative/sound-loops.ts`).
 * Points are POI-relative on world axes (the dhaba's frame is turned 180°, so its prefab's local
 * (x, z) is (−x, −z) here). Synth loops are placeholders for recordings (M9.1).
 */
/** Night 2's phones ringing across town (P16.6), each until it's lifted: [place, poi, at]. */
const N2_PHONES = [
  ['dhaba', 'poi:dhaba', [13.17, 0.9, 20.58]],
  ['talkies', 'poi:talkies', [8.65, 0.9, -15]],
  ['bus', 'poi:bus-stand', [10.35, 0.9, 10.45]],
  ['phc', 'poi:phc-hostel', [-10.85, 0.9, 10.85]],
  ['post', 'poi:post-exchange', [-14.85, 0.9, 8.55]],
] as const;

export const SOUND_LOOPS: readonly SoundLoop[] = SoundLoopsSchema.parse([
  // P17.4: the station's diesel running once it has caught (brief P17-T3's `generator` marker).
  {
    id: 'loop:generator',
    sound: 'synth:engine-idle',
    at: { poi: 'poi:relay-station', marker: 'generator', at: [0, 1, 0] },
    gain: 1,
    falloff: 'voice',
    when: { flag: 'flag:n5.power' },
  },
  ...N2_PHONES.map(([place, poi, at]) => ({
    id: `loop:n2-phone-${place}`,
    sound: 'synth:phone-ring',
    at: { poi, at },
    gain: 0.85,
    falloff: 'voice',
    when: {
      all: [
        { chapter: 'n2' },
        { time: { from: '22:00', until: '23:30' } },
        { not: { flag: `flag:n2.phone-${place}` } },
      ],
    },
  })),
  // The dhaba's PCO phone rings for him from the moment he arrives until he lifts it.
  {
    id: 'loop:dhaba-phone',
    sound: 'synth:phone-ring',
    at: { poi: 'poi:dhaba', at: [13.17, 0.9, 20.58] },
    gain: 0.9,
    falloff: 'voice',
    when: {
      all: [
        { chapter: 'prologue' },
        { flag: 'flag:prologue.arrived' },
        { not: { flag: 'flag:prologue.phone-answered' } },
      ],
    },
  },
  // Night 2: the exchange's phone rings for him late (Bhola's last call) until it's lifted.
  {
    id: 'loop:n2-bhola-call',
    sound: 'synth:phone-ring',
    at: { poi: 'poi:post-exchange', at: [-7.7, 4.3, 5.55] },
    gain: 0.9,
    falloff: 'voice',
    when: {
      all: [
        { chapter: 'n2' },
        { time: { from: '23:00', until: '23:59' } },
        { not: { flag: 'flag:n2.bhola-call' } },
      ],
    },
  },
  // The bazaar transformer, humming again once the fuse is rewired (Night 1).
  {
    id: 'loop:transformer-hum',
    sound: 'synth:mains-hum',
    at: { poi: 'poi:bazaar', at: [-4, 3.2, -8.6] },
    gain: 0.5,
    falloff: 'near',
    when: { flag: 'flag:n1.fuse-fixed' },
  },
  // Gurnam's truck at the junction, its engine still running days after he was taken; it dies
  // with Night 1.
  {
    id: 'loop:gurnam-engine',
    sound: 'synth:engine-idle',
    at: { poi: 'poi:dhaba', at: [28.7, 1.2, 23.5] },
    gain: 0.55,
    falloff: 'far',
    when: { night: { max: 1 } },
  },
]);
