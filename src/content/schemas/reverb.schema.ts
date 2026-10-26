import { z } from 'zod';
import { AMBIENCE_ZONES } from './ambience.schema';

/** The reverb's spaces (P9.6), each a generated impulse response. */
export const REVERB_SPACES = [
  'open',
  'forest',
  'valley',
  'town',
  'room',
  'hall',
  'stepwell',
] as const;
export type ReverbSpaceId = (typeof REVERB_SPACES)[number];

const Positive = z.number().positive();
const Vec3 = z.tuple([z.number(), z.number(), z.number()]);

const ImpulseSchema = z.object({
  lengthS: Positive,
  /** RT60, s. */
  decayS: Positive,
  predelayS: z.number().nonnegative(),
  brightHz: Positive,
  darkHz: Positive,
  tail: z.number().min(0).max(2),
  reflections: z.array(
    z.object({ delayS: Positive, gain: z.number().min(0).max(2), pan: z.number().min(-1).max(1) }),
  ),
  smearS: Positive,
});

/** An enclosed space by box: inside it (past half its fade), its space wins over the outdoors. */
const VolumeSchema = z
  .object({
    id: z.string().min(1),
    space: z.enum(REVERB_SPACES),
    min: Vec3,
    max: Vec3,
    fadeM: Positive,
  })
  .refine((v) => v.min.every((m, i) => m < (v.max[i] ?? m)), 'min < max on every axis');

export const ReverbSchema = z.object({
  spaces: z.record(z.enum(REVERB_SPACES), z.object({ impulse: ImpulseSchema, wet: Positive })),
  /** Outdoors: the space of the dominant ambience zone. */
  zones: z.record(z.enum(AMBIENCE_ZONES), z.enum(REVERB_SPACES)),
  /** Where no zone applies (test levels outside their volumes). */
  fallback: z.enum(REVERB_SPACES),
  /** Enclosed spaces by level id or world id (both apply in an open-world level). */
  volumes: z.record(z.string(), z.array(VolumeSchema)),
  /** Bus → send level into the reverb (post-fader). */
  sends: z.object({ sfx: z.number().min(0).max(1), voice: z.number().min(0).max(1) }),
  /** Ambience one-shots (owls, dogs, …) send from their emitters at this level. */
  oneShotSend: z.number().min(0).max(1),
  /** The inputs crossfade over this long when the space changes, s. */
  crossfadeS: Positive,
  /** A new outdoor zone must lead the current one's by this much to switch (no flapping at edges). */
  margin: z.number().min(0).max(0.5),
  tickHz: Positive,
});

export type ReverbDef = z.output<typeof ReverbSchema>;
export type ReverbVolumeDef = ReverbDef['volumes'][string][number];
