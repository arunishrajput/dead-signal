import { z } from 'zod';
import { ConditionSchema } from './narrative.schema';

const Vec3 = z.tuple([z.number(), z.number(), z.number()]);

/**
 * Standing water in a POI (P17.1: the baoli's tank), its surface at one of `levels`: the last
 * level whose `when` holds (the first has none: the water as found). The level eases between
 * them at `drainMPerS`. While the water stands more than `wadeM` over a barrier's foot, the
 * barrier (a wall the player alone can't pass, across a flight's top step) is up.
 */
export const PoolDefSchema = z
  .object({
    id: z.string().regex(/^pool:[a-z0-9-]+$/),
    poi: z.string().regex(/^poi:[a-z0-9-]+$/),
    /** The surface's rectangle in the POI's frame (unturned POIs: world axes), m. */
    rect: z.object({ x0: z.number(), z0: z.number(), x1: z.number(), z1: z.number() }).strict(),
    levels: z
      .array(z.object({ y: z.number(), when: ConditionSchema.optional() }).strict())
      .min(1)
      .refine((l) => l[0]?.when === undefined, {
        message: 'the first level is the water as found',
      }),
    drainMPerS: z.number().positive(),
    barriers: z
      .array(
        z
          .object({
            /** The top step's middle (feet), in the POI's frame. */
            at: Vec3,
            yawDeg: z.number().default(0),
            widthM: z.number().positive(),
            heightM: z.number().positive().default(2.2),
            /** The flight's foot: the barrier stands while the water is over this by `wadeM`. */
            footY: z.number(),
          })
          .strict(),
      )
      .default([]),
    wadeM: z.number().nonnegative().default(0.3),
    /** The water's colour (dark, still) and its gloss. */
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    roughness: z.number().min(0).max(1),
  })
  .strict();
export type PoolDef = z.output<typeof PoolDefSchema>;
export const PoolsSchema = z.array(PoolDefSchema);
