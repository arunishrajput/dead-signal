import { z } from 'zod';

/** Music states (P9.8, GDD §12: sparse). */
export const MUSIC_STATES = ['silence', 'dread', 'lullaby'] as const;
export type MusicState = (typeof MUSIC_STATES)[number];
export const STINGERS = ['rise', 'hit'] as const;
export type StingerId = (typeof STINGERS)[number];

const Unit = z.number().min(0).max(1);

export const MusicSchema = z.object({
  /** The dread bed: the tanpura drone at Sa = `saHz`, souring with fear (GDD §12). */
  dread: z.object({
    saHz: z.number().positive(),
    gain: z.number().positive(),
    brightness: Unit,
    /** Fear (0–1) where it starts to sour and where it's fully out of tune. */
    detuneFear: z.tuple([Unit, Unit]),
    /** On its own, the bed comes in at this fear and leaves below `offFear` (hysteresis). */
    onFear: Unit,
    offFear: Unit,
  }),
  lullaby: z.object({ gain: z.number().positive() }),
  /** States crossfade over this long, s. */
  fadeS: z.number().positive(),
  stingers: z.object({
    gain: z.record(z.enum(STINGERS), z.number().positive()),
    /** Which stinger answers which scare (`scare:triggered`); unknown scares get `fallback`. */
    scares: z.record(z.string().regex(/^scare:[a-z0-9-]+$/), z.enum(STINGERS)),
    fallback: z.enum(STINGERS),
    /** The lamps dying (`director:lights-out`). */
    lightsOut: z.enum(STINGERS),
  }),
  tickHz: z.number().positive(),
});

export type MusicDef = z.output<typeof MusicSchema>;
