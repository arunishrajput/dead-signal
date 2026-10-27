import { z } from 'zod';
import { SURFACES } from '../world/surfaces';

/** A footstep layer: one of a numbered set of recorded steps, or a synthesized wet layer. */
const LayerSchema = z.union([
  z.object({
    /** Asset ids `<sounds>-01` … `<sounds>-NN` (`assets/manifest.json`). */
    sounds: z.string().regex(/^sfx\/[a-z0-9-]+$/),
    count: z.number().int().min(1).max(20),
    gain: z.number().positive(),
    rate: z.number().positive().default(1),
  }),
  z.object({
    /** Rendered at load in the synth worker (`engine/audio/dsp/calls.ts`). */
    synth: z.enum(['splash', 'squelch']),
    gain: z.number().positive(),
    rate: z.number().positive().default(1),
  }),
]);

const Three = z.tuple([z.number(), z.number(), z.number()]);

/** Footsteps by surface (P9.5, GDD §7.4): what each walkable surface sounds like underfoot. */
export const FootstepsSchema = z.object({
  surfaces: z.record(z.enum(SURFACES), z.array(LayerSchema).min(1)),
  /**
   * Soaked ground sounds like what it has become (the monsoon turns forest floor to mud): past
   * `from` wetness, each surface named here is heard as its replacement. Sound only: noise (GDD
   * §7.4) still follows the ground's own surface.
   */
  soaked: z.object({
    from: z.number().min(0).max(1),
    becomes: z.partialRecord(z.enum(SURFACES), z.enum(SURFACES)),
  }),
  /** On these surfaces, a splash joins in once the ground is wet: × (wetness − from) / (1 − from). */
  wet: z.object({
    surfaces: z.array(z.enum(SURFACES)),
    from: z.number().min(0).max(1),
    gain: z.number().positive(),
  }),
  /**
   * Roads' puddles (potholes, ruts) aren't known on the CPU yet: on wet asphalt (`surface`), a
   * share of spots (cells of `cellM`, hashed, so a spot stays the same) splash like a puddle.
   */
  roadPuddles: z.object({
    surface: z.enum(SURFACES),
    share: z.number().min(0).max(1),
    cellM: z.number().positive(),
    from: z.number().min(0).max(1),
  }),
  /** Loudness by speed (m/s → gain), between: a crouch, a walk, a sprint. */
  speed: z.object({ mps: Three, gain: Three }),
  /** Every step varies by up to ± these (fraction). */
  jitter: z.object({ gain: z.number().min(0).max(0.5), rate: z.number().min(0).max(0.2) }),
  /** Left and right feet sit this far off centre (stereo pan). */
  pan: z.number().min(0).max(0.5),
  /** Landing: both feet at once, louder with the fall speed. */
  landing: z.object({
    minFallMps: z.number().nonnegative(),
    gainPerMps: z.number().positive(),
    maxGain: z.number().positive(),
    rate: z.number().positive(),
  }),
  /** Jumping off: one step's scuff. */
  jumpGain: z.number().positive(),
  /** Synth variants rendered per wet layer. */
  synthVariants: z.number().int().min(1).max(8),
});

export type FootstepsDef = z.output<typeof FootstepsSchema>;
export type FootstepLayer = FootstepsDef['surfaces'][keyof FootstepsDef['surfaces']][number];
