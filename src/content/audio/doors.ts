import { DoorSoundsSchema } from '../schemas/doors.schema';

/**
 * What Kalaghat's doors sound like (P10.4): Kenney's CC0 RPG Audio (`sfx/door-open-*`,
 * `sfx/door-close-*`, the metal latch) and its creaking timber. A slam is the close played louder
 * and lower, heard further off. Recordings peak near full scale; gains are before distance.
 */
export const DOOR_SOUNDS = DoorSoundsSchema.parse({
  open: { sounds: 'sfx/door-open', count: 2, gain: 0.7, rate: [0.94, 1.04] },
  close: { sounds: 'sfx/door-close', count: 4, gain: 0.65, rate: [0.95, 1.05] },
  slam: {
    sounds: 'sfx/door-close',
    count: 4,
    gain: 1.3,
    rate: [0.82, 0.9],
    falloff: 'voice',
  },
  locked: { sounds: 'sfx/latch-metal', count: 1, gain: 0.8, rate: [0.95, 1.08] },
  creak: {
    sounds: 'sfx/creak-wood',
    count: 3,
    gain: 0.45,
    rate: [0.9, 1.05],
    delayS: [0.08, 0.3],
  },
});
