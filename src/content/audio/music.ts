import { MusicSchema } from '../schemas/music.schema';

/**
 * The score (P9.8, GDD §12): sparse. Mostly silence; a tanpura bed that bends out of tune as fear
 * rises; Sharda's lullaby on a music box (the main theme); stingers when something is seen.
 */
export const MUSIC = MusicSchema.parse({
  dread: {
    // Sa on C3: under the voices, above the rain's rumble.
    saHz: 130.8,
    gain: 0.3,
    brightness: 0.45,
    detuneFear: [0.4, 0.95],
    onFear: 0.35,
    offFear: 0.22,
  },
  lullaby: { gain: 0.22 },
  fadeS: 3,
  stingers: {
    gain: { rise: 0.55, hit: 0.7 },
    scares: { 'scare:slice-figure': 'hit', 'scare:test': 'hit', 'listener:grab': 'hit' },
    fallback: 'hit',
    lightsOut: 'rise',
  },
  tickHz: 10,
});
