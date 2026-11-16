import type { SoundLoop } from '../schemas/sound-loop.schema';
import { SoundLoopsSchema } from '../schemas/sound-loop.schema';

/**
 * Sounds that loop at places while the story says so (P16.1, `game/narrative/sound-loops.ts`).
 * Points are POI-relative on world axes (the dhaba's frame is turned 180°, so its prefab's local
 * (x, z) is (−x, −z) here). Synth loops are placeholders for recordings (M9.1).
 */
export const SOUND_LOOPS: readonly SoundLoop[] = SoundLoopsSchema.parse([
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
