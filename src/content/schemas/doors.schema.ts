import { z } from 'zod';

const Positive = z.number().positive();
const NonNegative = z.number().nonnegative();

/**
 * How hinged doors move (P10.4, `game/world/doors.ts`, ARCHITECTURE §10.4): the swing, the slam,
 * a locked door's rattle, the blocking test's margin and the noise each door
 * sound makes (GDD §7.4). Angles in degrees, times in seconds, lengths in metres.
 */
export const DoorTuningSchema = z.object({
  /** How far a door opens from shut. */
  openDeg: z.number().min(30).max(170),
  /** A full swing, shut ↔ open; a partial one (a reversal) takes its share of it. */
  swingS: Positive,
  /** No swing is shorter than this (a reversal right after the start). */
  minSwingS: Positive,
  /** The swing's ease in and out: t^p / (t^p + (1 − t)^p); 2 is smooth, higher is heavier. */
  easePower: z.number().min(1).max(6),
  /** A slam shuts a fully open door in this long (a partly open one in its share)… */
  slamS: Positive,
  /** …accelerating all the way: t^p. */
  slamPower: z.number().min(1).max(4),
  /** A locked door gives this far toward the push and knocks back on its latch `knocks` times. */
  rattle: z.object({
    deg: Positive,
    s: Positive,
    knocks: z.number().int().min(1).max(6),
  }),
  /**
   * A swing step holds while its leaf, grown by this on the face it moves toward, would touch the
   * player or a creature (at least a sprint's step in one fixed step: 5.2 m/s ÷ 60).
   */
  blockMarginM: NonNegative,
  /**
   * The door's focus point (P11.1) stands this high over its doorway's middle: about where the eye
   * rests on a door within reach, so an open one (its leaf swung out of the centre ray) still takes
   * focus looking through it, inside the 15° cone from arm's length.
   */
  focusHeightM: Positive,
  /** The odds an opening door creaks as well (`content/audio/doors.ts`' `creak`). */
  creakChance: z.number().min(0).max(1),
  /** Each door sound's noise radius (GDD §7.4), sent as `noise:emitted` (AI hearing, P13). */
  noiseM: z.object({
    open: NonNegative,
    close: NonNegative,
    slam: NonNegative,
    locked: NonNegative,
  }),
  /** Sounds and events come from this far up the hinge line (about a latch's height). */
  soundHeightM: NonNegative,
});

export type DoorTuning = z.output<typeof DoorTuningSchema>;

/** A numbered set of recorded sounds, `<sounds>-01` … `<sounds>-NN`, and how it plays. */
const DoorSoundSetSchema = z.object({
  /** Asset ids `<sounds>-01` … (`assets/manifest.json`). */
  sounds: z.string().regex(/^sfx\/[a-z0-9-]+$/),
  count: z.number().int().min(1).max(20),
  gain: Positive,
  /** Playback rate, drawn evenly in [min, max] per play. */
  rate: z.tuple([Positive, Positive]).default([1, 1]),
  /** Distance falloff (`AUDIO_TUNING.distance`). */
  falloff: z.enum(['near', 'voice', 'far']).default('near'),
});

export type DoorSoundSet = z.output<typeof DoorSoundSetSchema>;

/** What doors sound like by event (P10.4): Kenney's CC0 RPG Audio doors, latch and creaks. */
export const DoorSoundsSchema = z.object({
  /** `door:opened`: the leaf starts to swing. */
  open: DoorSoundSetSchema,
  /** `door:closed`: the leaf meets the frame at the end of a swing. */
  close: DoorSoundSetSchema,
  /** `door:slammed`: a loud close at the end of a slam. */
  slam: DoorSoundSetSchema,
  /** `door:locked`: a try on a locked door, the latch rattling. */
  locked: DoorSoundSetSchema,
  /** Joins an opening (`DoorTuning.creakChance`), a little after it starts. */
  creak: DoorSoundSetSchema.extend({ delayS: z.tuple([NonNegative, NonNegative]) }),
});

export type DoorSounds = z.output<typeof DoorSoundsSchema>;
