import { z } from 'zod';

/**
 * A scare (P14.3, GDD §9.1): what the Horror Director chooses from (class, budget, context) and
 * what it does (actions, run in order, each after its `delayS`). Executors live in
 * `game/ai/scares/`; the library in `content/scares/library.ts`.
 */

const range = z.tuple([z.number().min(0), z.number().min(0)]);

/** Where a sound or a figure is placed, relative to the player. */
export const ScarePlaceSchema = z.enum([
  /** Behind them (outside the view), `distanceM` away. */
  'behind',
  /** Ahead, inside the view, `distanceM` away. */
  'ahead',
  /** Off to one side, at the edge of the view. */
  'side',
  /** Anywhere round them. */
  'around',
  /** Above and near (a roof, a tree). */
  'above',
  /** The nearest door within `withinM`. */
  'door',
  /** The nearest radio (a POI's radio spot) within `withinM`. */
  'radio',
]);
export type ScarePlace = z.output<typeof ScarePlaceSchema>;

const Place = z.object({
  at: ScarePlaceSchema,
  distanceM: range.default([8, 14]),
  /** For `door` and `radio`: the farthest one considered, m. */
  withinM: z.number().positive().default(30),
});

export const ScareActionSchema = z.discriminatedUnion('kind', [
  /** A recorded sound (`sound:requested`), `repeat` times `intervalS` apart. */
  z.object({
    kind: z.literal('sound'),
    delayS: z.number().min(0).default(0),
    asset: z.string().regex(/^sfx\//),
    place: Place,
    gain: z.number().positive().default(1),
    falloff: z.enum(['near', 'voice', 'far']).default('voice'),
    heightM: z.number().default(0),
    repeat: z.number().int().min(1).default(1),
    intervalS: z.number().min(0).default(0.5),
  }),
  /** One of the ambience's synthesized calls (`shot:dog`, `shot:owl`, `shot:jackals`, `shot:creak`). */
  z.object({
    kind: z.literal('ambience'),
    delayS: z.number().min(0).default(0),
    shot: z.string().regex(/^shot:/),
  }),
  /** The nearest door within `withinM`: slammed shut (it must be open) or swung open (shut, unlocked). */
  z.object({
    kind: z.literal('door'),
    delayS: z.number().min(0).default(0),
    action: z.enum(['slam', 'open']),
    withinM: z.number().positive().default(25),
  }),
  /** The streetlights die one after another toward the player (`director:lights-out`). */
  z.object({
    kind: z.literal('lights'),
    delayS: z.number().min(0).default(0),
    radiusM: z.number().positive().default(60),
    intervalS: z.number().positive().default(0.7),
  }),
  /** A lightning strike `distanceM` off (the Director's: `lightning:struck` cause `director`). */
  z.object({
    kind: z.literal('lightning'),
    delayS: z.number().min(0).default(0),
    distanceM: range.default([300, 600]),
  }),
  /** A voice line from a place (a radio switching on in a shop). */
  z.object({
    kind: z.literal('voice'),
    delayS: z.number().min(0).default(0),
    line: z.string().regex(/^line:/),
    place: Place,
  }),
  /** A figure that isn't there: it vanishes when approached or looked at for `gazeS`. */
  z.object({
    kind: z.literal('apparition'),
    delayS: z.number().min(0).default(0),
    figure: z.enum(['sharda', 'child', 'shade']),
    place: Place,
    /** Gone when the player comes this close, m. */
    vanishM: z.number().positive().default(6),
    /** Gone after being looked at this long, s (GDD §8.6: 1.5 s). */
    gazeS: z.number().positive().default(1.5),
    /** Gone after this long whatever happens, s. */
    lifeS: z.number().positive().default(25),
    /** A sudden one: a stinger the moment it's first seen (jump scares). */
    stingOnSight: z.boolean().default(false),
  }),
  /** The player's own footsteps go on a few steps after they stop. */
  z.object({
    kind: z.literal('echo-steps'),
    delayS: z.number().min(0).default(0),
    steps: z.number().int().min(1).default(3),
    /** Waits up to this long for the player to stop, s. */
    waitS: z.number().positive().default(20),
  }),
  /** An object set down behind the player while unseen, moved again the next time they look away. */
  z.object({
    kind: z.literal('object'),
    delayS: z.number().min(0).default(0),
    model: z.string().regex(/^mdl\//),
    place: Place,
    lifeS: z.number().positive().default(90),
  }),
  /** A creature shown for a moment: it appears close, screams, and is gone (the Chudail's drop). */
  z.object({
    kind: z.literal('creature'),
    delayS: z.number().min(0).default(0),
    creature: z.enum(['chudail']),
    place: Place,
  }),
  /** The game itself: the pause menu's dial drifts to a frequency; a save slot's name flickers. */
  z.object({
    kind: z.literal('meta'),
    delayS: z.number().min(0).default(0),
    what: z.enum(['dial', 'slot']),
    dialKhz: z.number().default(1008),
    slotText: z.string().default('VIKRAM NEGI — 1986'),
  }),
]);
export type ScareAction = z.output<typeof ScareActionSchema>;

export const ScareClassSchema = z.enum([
  'ambient',
  'environmental',
  'apparition',
  'audio-psych',
  'object-memory',
  'jump',
  'meta',
]);

export const ScareDefSchema = z
  .object({
    id: z.string().regex(/^scare:[a-z0-9-]+$/),
    class: ScareClassSchema,
    /** A major scare (a jump always is): none within 90 s of another. */
    major: z.boolean().default(false),
    /** Its own cooldown, s (the Director never repeats one within 20 min anyway). */
    cooldownS: z.number().min(0).default(600),
    weight: z.number().positive().default(1),
    requires: z.array(z.string()).default([]),
    forbids: z.array(z.string()).default([]),
    storyOnly: z.boolean().default(false),
    /** The fear spike, BPM (the fear system's `scare:triggered`). */
    fear: z.number().min(0).max(120),
    /** The music's answer: a rising swell, a hit, or none (most ambient scares). */
    stinger: z.enum(['rise', 'hit', 'none']).default('none'),
    actions: z.array(ScareActionSchema).min(1),
    /** What it is, for the debug list and the docs. */
    note: z.string(),
  })
  .superRefine((def, ctx) => {
    if (def.class === 'jump' && !def.major) {
      ctx.addIssue({ code: 'custom', message: 'a jump scare is major', path: ['major'] });
    }
  });
export type ScareDef = z.output<typeof ScareDefSchema>;

export const ScareLibrarySchema = z.array(ScareDefSchema).superRefine((defs, ctx) => {
  const seen = new Set<string>();
  defs.forEach((d, i) => {
    if (seen.has(d.id))
      ctx.addIssue({ code: 'custom', message: `duplicate ${d.id}`, path: [i, 'id'] });
    seen.add(d.id);
  });
});
