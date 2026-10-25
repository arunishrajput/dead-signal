import { z } from 'zod';
import { BIOMES, GROUND_MATERIALS } from './world.schema';

/**
 * What grows and lies where in an open world (P5.2, ARCHITECTURE §10.2): scatter layers in order,
 * each a Poisson spacing, a density per biome and masks, with variants (the species or models)
 * that share its space. The engine's scatter (`engine/procgen/scatter.ts`) runs them per chunk;
 * `game/world/scatter-spec.ts` maps biomes to the layout's zones.
 */
const Fraction = z.number().min(0).max(1);
const NonNegative = z.number().min(0);
const Positive = z.number().positive();
const BiomeSchema = z.enum(BIOMES);
const IdSchema = z.string().regex(/^[a-z0-9-]+$/);

/** 1 inside [min, max], fading to `floor` over `fade` outside. */
const BandSchema = z
  .object({
    min: z.number(),
    max: z.number(),
    fade: NonNegative,
    floor: Fraction.default(0),
  })
  .refine((b) => b.max >= b.min, 'a band needs max ≥ min');

const VariantSchema = z.object({
  id: IdSchema,
  /** Relative share among the layer's variants. */
  weight: Positive,
  /** Weight multipliers per biome (missing: 1). */
  biomes: z.partialRecord(BiomeSchema, NonNegative).default({}),
  /** Height relative to the chowk, m. */
  height: BandSchema.optional(),
  /** Slope as 1 − normal.y (0 flat, 0.29 at 45°). */
  slope: BandSchema.optional(),
  /** Preference over the ground materials (missing: 0); the weight is multiplied by the dot. */
  ground: z.partialRecord(z.enum(GROUND_MATERIALS), NonNegative).optional(),
  /** Uniform scale range. */
  scale: z.tuple([Positive, Positive]),
});

const LayerSchema = z.object({
  id: IdSchema,
  /** Minimum distance between the layer's instances, m. */
  spacingM: Positive,
  /** Chance a candidate stands, per biome (missing: 0). */
  biomes: z.partialRecord(BiomeSchema, Fraction),
  height: BandSchema.optional(),
  slope: BandSchema.optional(),
  /** Metres beyond a road's verge, the river's bank and a pad's edge (negative: may intrude). */
  clearance: z.object({ roadM: z.number(), channelM: z.number(), padM: z.number() }),
  /** Keep this far from instances of earlier layers. */
  avoid: z.array(z.object({ layer: IdSchema, radiusM: Positive })).default([]),
  variants: z.array(VariantSchema).min(1),
});

export const ScatterRulesSchema = z
  .object({
    world: z.string().regex(/^world:[a-z0-9-]+$/),
    layers: z.array(LayerSchema),
  })
  .superRefine((rules, ctx) => {
    const layers = new Set<string>();
    const variants = new Set<string>();
    rules.layers.forEach((layer, i) => {
      if (layers.has(layer.id)) {
        ctx.addIssue({
          code: 'custom',
          message: `duplicate layer ${layer.id}`,
          path: ['layers', i],
        });
      }
      for (const avoid of layer.avoid) {
        if (!layers.has(avoid.layer)) {
          ctx.addIssue({
            code: 'custom',
            message: `${layer.id} avoids ${avoid.layer}, which isn't an earlier layer`,
            path: ['layers', i, 'avoid'],
          });
        }
      }
      layers.add(layer.id);
      layer.variants.forEach((variant, v) => {
        if (variants.has(variant.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `duplicate variant ${variant.id}`,
            path: ['layers', i, 'variants', v],
          });
        }
        variants.add(variant.id);
        if (variant.scale[1] < variant.scale[0]) {
          ctx.addIssue({
            code: 'custom',
            message: 'scale range is backwards',
            path: ['layers', i, 'variants', v, 'scale'],
          });
        }
      });
    });
  });

export type ScatterRules = z.output<typeof ScatterRulesSchema>;
export type ScatterLayerRule = ScatterRules['layers'][number];
export type ScatterVariantRule = ScatterLayerRule['variants'][number];
