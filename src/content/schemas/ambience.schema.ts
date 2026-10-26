import { z } from 'zod';
import { BIOMES } from './world.schema';

/**
 * Ambience (P9.4, GDD §12): beds and one-shots weighted by zones. A zone is a biome of the open
 * world, the river's banks, or the inside of a building; zone weights at the listener sum each
 * layer's level.
 */
export const AMBIENCE_ZONES = [...BIOMES, 'river', 'interior'] as const;
export type AmbienceZone = (typeof AMBIENCE_ZONES)[number];

const Unit = z.number().min(0).max(1);
const Range = z
  .tuple([z.number().nonnegative(), z.number().nonnegative()])
  .refine(([a, b]) => a <= b, 'a range runs low to high');

/** How much each zone counts toward a layer (missing zones: 0). */
const ZoneWeightsSchema = z.partialRecord(z.enum(AMBIENCE_ZONES), z.number().min(0).max(2));

/** When it's heard: a level by day and by night, and what full rain does to it. */
const WhenSchema = z.object({
  day: Unit,
  night: Unit,
  /** × (1 + rain × this) at the weather's rain: −1 hushes it in full rain, +1 doubles it. */
  rain: z.number().min(-1).max(2),
});

export const AmbienceBedSchema = WhenSchema.extend({
  id: z.string().regex(/^bed:[a-z0-9-]+$/),
  /** The procedural source (engine/audio/dsp). */
  source: z.enum(['insects', 'frogs', 'water']),
  zones: ZoneWeightsSchema,
  /** Linear gain at full weight. */
  gain: z.number().positive(),
  /** The source's `amount` (insects and frogs: density; water: flow), plus this × rain. */
  amount: Unit,
  amountRain: z.number().min(0).max(1).default(0),
});

export const OneShotSchema = WhenSchema.extend({
  id: z.string().regex(/^shot:[a-z0-9-]+$/),
  /** Synthesized (rendered at load), or recorded: asset ids `<sounds>-01` … `-NN`. */
  synth: z.enum(['owl', 'jackals', 'dog', 'creak']).optional(),
  sounds: z
    .string()
    .regex(/^sfx\/[a-z0-9-]+$/)
    .optional(),
  /** Renders made at load, or recordings (each play picks one, never the last twice). */
  variants: z.number().int().min(1).max(6),
  zones: ZoneWeightsSchema,
  /** Seconds between calls at full weight (longer as the weight falls). */
  everyS: Range,
  /** How far away and how high above the listener it sounds, m. */
  distanceM: Range,
  heightM: Range,
  gain: z.number().positive(),
  /** The distance falloff preset (`content/tuning/audio.ts`). */
  falloff: z.enum(['near', 'voice', 'far']),
}).refine(
  (s) => (s.synth === undefined) !== (s.sounds === undefined),
  'a synth or sounds, not both',
);

export const AmbienceSchema = z.object({
  beds: z.array(AmbienceBedSchema),
  oneShots: z.array(OneShotSchema),
  /** Rain's hardness by zone (0 leaves … 1 tin roofs), mixed by weight over `default`. */
  rainHardness: z.object({ default: Unit, zones: ZoneWeightsSchema }),
  /** Thunder (from `lightning:thundered`): renders per distance class, placement and level. */
  thunder: z.object({
    variants: z.number().int().min(1).max(4),
    /** Class edges, m: near below the first, far beyond the second. */
    classM: Range,
    /** Where the emitter sits along the strike's bearing, and how high, m. */
    emitterM: z.number().positive(),
    heightM: z.number().nonnegative(),
    gain: z.number().positive(),
  }),
  /** Zone weights at the listener ease with this time constant, s (the crossfade). */
  crossfadeS: z.number().positive(),
  /** The river zone: full within `nearM` of the water's centre line, gone by `farM`. */
  river: z.object({ nearM: z.number().positive(), farM: z.number().positive() }),
  /** Night: from dusk's start to its end the level moves day → night; dawn the reverse. HH:MM. */
  night: z.object({
    duskFrom: z.string(),
    duskTo: z.string(),
    dawnFrom: z.string(),
    dawnTo: z.string(),
  }),
  /** How often the system re-weighs zones and layers, Hz. */
  tickHz: z.number().positive(),
});

export type AmbienceDef = z.output<typeof AmbienceSchema>;
export type AmbienceBedDef = AmbienceDef['beds'][number];
export type OneShotDef = AmbienceDef['oneShots'][number];
