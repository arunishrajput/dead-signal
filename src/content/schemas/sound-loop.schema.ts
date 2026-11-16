import { z } from 'zod';
import { ConditionSchema, LookTargetSchema } from './narrative.schema';

/** The synthesized loops (`engine/audio/dsp/machines.ts`): placeholders for recordings. */
export const SYNTH_LOOPS = ['phone-ring', 'engine-idle', 'mains-hum'] as const;
export type SynthLoop = (typeof SYNTH_LOOPS)[number];

/**
 * A sound that loops at a place while its condition holds (P16.1): a phone ringing until it's
 * answered, an abandoned truck's engine idling. `sound` is a recorded asset (`sfx/…`) or a synth
 * loop (`synth:<kind>`); `at` a point (POI-relative, world axes, metres over the ground there).
 */
export const SoundLoopSchema = z
  .object({
    id: z.string().regex(/^loop:[a-z0-9-]+$/),
    sound: z.union([
      z.string().regex(/^sfx\/[a-z0-9-]+$/),
      z.enum([
        'synth:phone-ring',
        'synth:engine-idle',
        'synth:mains-hum',
      ] satisfies `synth:${SynthLoop}`[]),
    ]),
    at: LookTargetSchema,
    gain: z.number().positive().max(2).default(1),
    falloff: z.enum(['near', 'voice', 'far']).default('voice'),
    when: ConditionSchema.optional(),
  })
  .strict();
export type SoundLoop = z.output<typeof SoundLoopSchema>;

export const SoundLoopsSchema = z.array(SoundLoopSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  for (const l of list) {
    if (ids.has(l.id)) ctx.addIssue({ code: 'custom', message: `duplicate loop ${l.id}` });
    ids.add(l.id);
  }
});
