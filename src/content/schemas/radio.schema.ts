import { z } from 'zod';
import { ConditionSchema, TaleIdSchema } from './narrative.schema';

const Positive = z.number().positive();
const NonNegative = z.number().nonnegative();

/** `station:<slug>` (CONVENTIONS §1). */
export type StationId = `station:${string}`;

/**
 * Something on the dial (P11.7, GDD §7.3): a frequency, where it's sent from (a POI's centre,
 * plus an offset in world metres (x, z); none: heard everywhere alike), how far it carries (clear within
 * `clearM`, gone by `rangeM`), whether only a raised antenna finds it, and its programme (voice
 * lines in turn, `gapS` apart). P15.6: ghost broadcasts are stations on the air only `when` their
 * condition holds; one heard through gives its `tale`.
 */
export const StationSchema = z
  .object({
    id: z.string().regex(/^station:[a-z0-9]+(-[a-z0-9]+)*$/),
    freqKhz: z.number().min(530).max(1600),
    poi: z.string().regex(/^poi:/).optional(),
    offsetM: z.tuple([z.number(), z.number()]).default([0, 0]),
    clearM: NonNegative,
    rangeM: Positive,
    antennaOnly: z.boolean().default(false),
    programme: z.object({
      lines: z.array(z.string().regex(/^line:/)).min(1),
      gapS: NonNegative,
    }),
    /** On the air only while this holds (P15.6: a ghost broadcast's hours, a night, a flag). */
    when: ConditionSchema.optional(),
    /** Heard through once, its programme gives this tale (P15.6, GDD §10). */
    tale: TaleIdSchema.optional(),
    /** A story flag hearing it through sets (P17.1: the lullaby's rule heard at the baoli's floor). */
    flag: z
      .string()
      .regex(/^flag:[a-z0-9.-]+$/)
      .optional(),
  })
  .refine((s) => s.rangeM > s.clearM, { message: 'rangeM must exceed clearM' });
export type Station = z.output<typeof StationSchema>;

export const StationsSchema = z.array(StationSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  for (const s of list) {
    if (ids.has(s.id)) ctx.addIssue({ code: 'custom', message: `duplicate station ${s.id}` });
    ids.add(s.id);
  }
});

/** The radio as an item (P11.7, GDD §7.3): the dial, the battery, the antenna, noise, ears. */
export const RadioItemTuningSchema = z.object({
  /** The MW band and its channel spacing (9 kHz in India), where the dial starts. */
  band: z.object({ minKhz: Positive, maxKhz: Positive, stepKhz: Positive, startKhz: Positive }),
  /** Q/E held while the set is raised sweep the dial this fast (a wheel notch is one step). */
  sweepKhzPerS: Positive,
  /** Holding the radio action this long switches the set on or off; a tap raises or lowers it. */
  powerHoldS: Positive,
  /** One cell keeps the set playing this long (GDD: a cell + the radio refills it). */
  cellS: Positive,
  /** Without the antenna raised, a station comes in at this share of its strength. */
  withoutAntenna: z.number().min(0).max(1),
  /** With it raised: facing away keeps this share; facing the source, all (cos^p lobe). */
  antennaFloor: z.number().min(0).max(1),
  antennaPower: z.number().min(1).max(16),
  /** Static as a warning (GDD §7.3): within this of a tagged source the hiss swells (a ^ power). */
  staticRangeM: Positive,
  staticPower: z.number().min(0.5).max(4),
  /** While on, the set is heard this far (GDD §7.4) in pulses this often. */
  noiseRadiusM: Positive,
  noisePulseHz: Positive,
  /** Covering the ears (hold V): how fast the world muffles and clears. */
  earsTimeConstantS: Positive,
  /** The dial's UI snapshot rate. */
  publishHz: Positive,
});
export type RadioItemTuning = z.output<typeof RadioItemTuningSchema>;
