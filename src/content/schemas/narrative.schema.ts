import { z } from 'zod';
import { WEATHER_IDS } from './weather.schema';

/**
 * The story's data (P15, GDD §4–§5, §10): chapters, flags, the conditions that read them, the
 * objectives graph, tales and the journal's notes. Pure data; `game/narrative/` evaluates it.
 */

/** The chapters (GDD §4): the Prologue, five nights, the Epilogue. */
export const CHAPTER_IDS = ['prologue', 'n1', 'n2', 'n3', 'n4', 'n5', 'epilogue'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];

/** `flag:<area>.<name>` (CONVENTIONS §1). */
export const FlagKeySchema = z.string().regex(/^flag:[a-z0-9-]+(\.[a-z0-9-]+)+$/);
export type FlagValue = boolean | number | string;
const FlagValueSchema = z.union([z.boolean(), z.number().finite(), z.string()]);

/** A flag the story declares: its kind and what it means (the table is the typed key set). */
export const FlagDefSchema = z.object({
  kind: z.enum(['boolean', 'number', 'string']),
  note: z.string().min(1),
});
export type FlagDef = z.output<typeof FlagDefSchema>;

/** `HH:MM`, 00:00–23:59. */
export const HhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const ObjectiveIdSchema = z.string().regex(/^objective:[a-z0-9-]+\.[a-z0-9-]+$/);
export const TaleIdSchema = z.string().regex(/^tale:\d\d$/);
export const NoteIdSchema = z.string().regex(/^note:[a-z0-9-]+\.[a-z0-9-]+$/);

/**
 * A condition over the story's state (pure data; `game/narrative/conditions.ts` evaluates it):
 * a flag (truthy, or equal to `is`), an item carried, tales collected, the night, a time-of-day
 * window (may wrap past midnight), an objective's status, the chapter; combined with all / any /
 * not.
 */
export type Condition =
  | { readonly flag: string; readonly is?: FlagValue }
  | { readonly item: string }
  | { readonly tales: { readonly min: number } }
  | { readonly night: { readonly min?: number; readonly max?: number } }
  | { readonly time: { readonly from: string; readonly until: string } }
  | { readonly objective: string; readonly is: 'active' | 'done' }
  | { readonly chapter: ChapterId }
  | { readonly all: readonly Condition[] }
  | { readonly any: readonly Condition[] }
  | { readonly not: Condition };

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ flag: FlagKeySchema, is: FlagValueSchema.optional() }).strict(),
    z.object({ item: z.string().regex(/^item:/) }).strict(),
    z.object({ tales: z.object({ min: z.number().int().min(0).max(25) }) }).strict(),
    z
      .object({
        night: z
          .object({ min: z.number().int().min(0).optional(), max: z.number().int().optional() })
          .strict(),
      })
      .strict(),
    z.object({ time: z.object({ from: HhmmSchema, until: HhmmSchema }).strict() }).strict(),
    z.object({ objective: ObjectiveIdSchema, is: z.enum(['active', 'done']) }).strict(),
    z.object({ chapter: z.enum(CHAPTER_IDS) }).strict(),
    z.object({ all: z.array(ConditionSchema).min(1) }).strict(),
    z.object({ any: z.array(ConditionSchema).min(1) }).strict(),
    z.object({ not: ConditionSchema }).strict(),
  ]),
);

/**
 * An event to wait for: a game event's name and payload fields that must match exactly (shallow;
 * `pos` and the like can't be matched). The game checks the names against its event map.
 */
export const EventMatchSchema = z
  .object({
    event: z.string().regex(/^[a-z]+:[a-z-]+$/),
    where: z.record(z.string(), FlagValueSchema).default({}),
  })
  .strict();
export type EventMatch = z.output<typeof EventMatchSchema>;

/** A flag to set (true by default). */
export const FlagSetSchema = z
  .object({ flag: FlagKeySchema, value: FlagValueSchema.default(true) })
  .strict();

/**
 * An objective (P15.1): locked until every `requires` is done (and `activeWhen` holds, if given),
 * then active until it's done: when `completeWhen` holds, or `completeOn` happens while it's
 * active. Done sets its `sets`. `hidden` keeps an optional one out of the journal until active.
 * Its text is the journal's (`en.journal.objectives[id]`).
 */
export const ObjectiveDefSchema = z
  .object({
    id: ObjectiveIdSchema,
    chapter: z.enum(CHAPTER_IDS),
    requires: z.array(ObjectiveIdSchema).default([]),
    activeWhen: ConditionSchema.optional(),
    completeWhen: ConditionSchema.optional(),
    completeOn: EventMatchSchema.optional(),
    sets: z.array(FlagSetSchema).default([]),
    optional: z.boolean().default(false),
  })
  .strict()
  .refine((o) => o.completeWhen !== undefined || o.completeOn !== undefined, {
    message: 'an objective needs completeWhen or completeOn',
  });
export type ObjectiveDef = z.output<typeof ObjectiveDefSchema>;

/** The graph: unique ids, prerequisites that exist and come with no cycle. */
export const ObjectivesSchema = z.array(ObjectiveDefSchema).superRefine((list, ctx) => {
  const byId = new Map<string, ObjectiveDef>();
  for (const o of list) {
    if (byId.has(o.id)) ctx.addIssue({ code: 'custom', message: `duplicate objective ${o.id}` });
    byId.set(o.id, o);
  }
  for (const o of list) {
    for (const r of o.requires) {
      if (!byId.has(r)) ctx.addIssue({ code: 'custom', message: `${o.id} requires unknown ${r}` });
    }
  }
  // A cycle would leave its objectives locked for ever.
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, path: readonly string[]): void => {
    const s = state.get(id);
    if (s === 'done') return;
    if (s === 'visiting') {
      ctx.addIssue({ code: 'custom', message: `objective cycle: ${[...path, id].join(' → ')}` });
      return;
    }
    state.set(id, 'visiting');
    for (const r of byId.get(id)?.requires ?? []) visit(r, [...path, id]);
    state.set(id, 'done');
  };
  for (const o of list) visit(o.id, []);
});

/** Where the tales come from (GDD §10): voiced on a ghost broadcast or a tape, read in a letter
 * or in the world. */
export const TALE_SOURCES = ['broadcast', 'tape', 'letter', 'world'] as const;

/**
 * One of the 25 tales (GDD §10, *Kahaniyan*): a townsperson's story from before the Night, found
 * on the radio, a tape, a letter or in the world. Its texts are the journal's
 * (`en.journal.tales[id]`); a voiced one's fragment and question are its `lines` (the voice
 * script's, in order); `poi` is where it's found, `chapter` the night it can first be.
 */
export const TaleDefSchema = z
  .object({
    id: TaleIdSchema,
    number: z.number().int().min(1).max(25),
    source: z.enum(TALE_SOURCES),
    chapter: z.enum(CHAPTER_IDS),
    poi: z.string().regex(/^poi:[a-z0-9-]+$/),
    lines: z.array(z.string().regex(/^line:[a-z0-9-]+$/)).default([]),
  })
  .strict()
  .refine((t) => (t.source === 'broadcast' || t.source === 'tape') === t.lines.length > 0, {
    message: 'a broadcast or a tape is voiced (lines); a letter or a reading is not',
  });
export type TaleDef = z.output<typeof TaleDefSchema>;

export const TalesSchema = z.array(TaleDefSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  const numbers = new Set<number>();
  for (const t of list) {
    if (ids.has(t.id)) ctx.addIssue({ code: 'custom', message: `duplicate tale ${t.id}` });
    if (numbers.has(t.number)) ctx.addIssue({ code: 'custom', message: `tale ${t.number} twice` });
    if (t.id !== `tale:${String(t.number).padStart(2, '0')}`) {
      ctx.addIssue({ code: 'custom', message: `${t.id} isn't tale number ${t.number}` });
    }
    ids.add(t.id);
    numbers.add(t.number);
  }
});

/** A note Vikram jots in his diary (the journal's notes; its text `en.journal.notes[id]`). */
export const NoteDefSchema = z.object({ id: NoteIdSchema, chapter: z.enum(CHAPTER_IDS) }).strict();
export type NoteDef = z.output<typeof NoteDefSchema>;

// --- triggers (P15.2) -------------------------------------------------------------------------

/** A prefab marker's id (P17): the story places things by the POI builders' named spots. */
const MarkerId = z.string().regex(/^[a-z0-9-]+$/);

/**
 * A place: a POI's centre (or, with `marker`, that marker of its prefab) plus an offset (x, z, m,
 * on world axes), or a world point; a circle of `radiusM`.
 */
export const AreaSchema = z
  .object({
    poi: z.string().regex(/^poi:/).optional(),
    marker: MarkerId.optional(),
    at: z.tuple([z.number(), z.number()]).default([0, 0]),
    radiusM: z.number().positive(),
  })
  .strict()
  .refine((a) => !a.marker || a.poi, { message: 'a marker belongs to a POI' });
export type Area = z.output<typeof AreaSchema>;

/**
 * A point: a POI's centre plus an offset (x, y, z, m on world axes; y above the POI's ground), or
 * with `marker` that marker of its prefab (its height above the POI's origin) plus the offset.
 */
export const LookTargetSchema = z
  .object({
    poi: z.string().regex(/^poi:/).optional(),
    marker: MarkerId.optional(),
    at: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  })
  .strict()
  .refine((t) => !t.marker || t.poi, { message: 'a marker belongs to a POI' });

/**
 * When a trigger fires (P15.2): on entering or leaving an area, after looking at a point (within
 * `withinDeg` of the view's centre, from no further than `maxM`, for `holdS`), on entering a time
 * window, when a condition becomes true, or on a story event.
 */
export const TriggerWhenSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('enter'), area: AreaSchema }).strict(),
  z.object({ kind: z.literal('exit'), area: AreaSchema }).strict(),
  z
    .object({
      kind: z.literal('look-at'),
      target: LookTargetSchema,
      withinDeg: z.number().positive().max(90),
      maxM: z.number().positive(),
      holdS: z.number().nonnegative().default(0.5),
    })
    .strict(),
  z.object({ kind: z.literal('time'), from: HhmmSchema, until: HhmmSchema }).strict(),
  z.object({ kind: z.literal('flag'), condition: ConditionSchema }).strict(),
  z.object({ kind: z.literal('event'), match: EventMatchSchema }).strict(),
]);
export type TriggerWhen = z.output<typeof TriggerWhenSchema>;

/**
 * What the story does (P15.2; the sequences' steps reuse them, P15.3): set a flag, jot a note,
 * play a voice line (clean, through the radio, or `from` a point), queue a Director scare, send a
 * Nishi call (`spare`: a story call that can't kill, the Prologue's first), run a sequence; P16.1:
 * collect a tale (a tape heard through, a letter read), show a key hint for actions (the
 * tutorial: the binding's glyph and a word, no text walls), play a one-shot sound.
 */
const SetFlagAction = z.object({
  do: z.literal('setFlag'),
  flag: FlagKeySchema,
  value: FlagValueSchema.default(true),
});
const NoteAction = z.object({ do: z.literal('note'), note: NoteIdSchema });
const VoiceAction = z.object({
  do: z.literal('voice'),
  line: z.string().regex(/^line:/),
  radio: z.boolean().default(false),
  /** Spoken from a point (POI-relative), else close and non-spatial. */
  from: LookTargetSchema.optional(),
});
const ScareAction = z.object({ do: z.literal('scare'), scare: z.string().regex(/^scare:/) });
const NishiAction = z.object({
  do: z.literal('nishi'),
  voice: z.enum(['sharda', 'bhola', 'jaiswal']).optional(),
  third: z.boolean().default(false),
  spare: z.boolean().default(false),
});
const SequenceAction = z.object({
  do: z.literal('sequence'),
  sequence: z.string().regex(/^sequence:/),
  /** Skips one running (its lasting steps applied) instead of queueing after it (P17.5). */
  interrupt: z.boolean().default(false),
});
const SoundAction = z.object({
  do: z.literal('sound'),
  /** A recorded asset (`sfx/…`) or a synthesized one-shot (`synth:engine-stall`). */
  sound: z.string().regex(/^(sfx\/|synth:)[a-z0-9-]+$/),
  from: LookTargetSchema.optional(),
  gain: z.number().positive().max(2).default(1),
});
const TaleAction = z.object({
  do: z.literal('tale'),
  tale: TaleIdSchema,
  via: z.enum(['tape', 'letter', 'world']),
});
/** The actions a key hint can show (the tutorial's verbs). */
export const HINT_ACTIONS = [
  'moveForward',
  'sprint',
  'crouch',
  'flashlight',
  'focusBeam',
  'radio',
  'tuneUp',
  'antenna',
  'coverEars',
  'inventory',
  'journal',
  'map',
  'watch',
  'interact',
] as const;
export type HintAction = (typeof HINT_ACTIONS)[number];
const HintAction = z.object({
  do: z.literal('hint'),
  actions: z.array(z.enum(HINT_ACTIONS)).min(1).max(3),
});

/** Takes items from what he carries (P17.1: the payal and a diya left at the baoli's steps). */
const TakeAction = z.object({
  do: z.literal('take'),
  item: z.string().regex(/^item:[a-z0-9-]+$/),
  count: z.number().int().min(1).default(1),
});

/** Opens a paper in the reader and files it, as if picked up (P17.1: the ledger on its lectern). */
const ReadAction = z.object({
  do: z.literal('read'),
  document: z.string().regex(/^doc:[a-z0-9-]+$/),
});

export const StoryActionSchema = z.discriminatedUnion('do', [
  SetFlagAction.strict(),
  NoteAction.strict(),
  VoiceAction.strict(),
  ScareAction.strict(),
  NishiAction.strict(),
  SequenceAction.strict(),
  TaleAction.strict(),
  HintAction.strict(),
  SoundAction.strict(),
  TakeAction.strict(),
  ReadAction.strict(),
]);
export type StoryAction = z.output<typeof StoryActionSchema>;

/**
 * A trigger (P15.2): when it fires, if its `conditions` hold, its actions run in order. A `once`
 * trigger fires a single time per game (saved); a repeating one waits `cooldownS` between fires.
 */
export const TriggerDefSchema = z
  .object({
    id: z.string().regex(/^trigger:[a-z0-9-]+\.[a-z0-9-]+$/),
    when: TriggerWhenSchema,
    conditions: ConditionSchema.optional(),
    once: z.boolean().default(true),
    cooldownS: z.number().nonnegative().default(0),
    actions: z.array(StoryActionSchema).min(1),
  })
  .strict();
export type TriggerDef = z.output<typeof TriggerDefSchema>;

export const TriggersSchema = z.array(TriggerDefSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  for (const t of list) {
    if (ids.has(t.id)) ctx.addIssue({ code: 'custom', message: `duplicate trigger ${t.id}` });
    ids.add(t.id);
  }
});

/** A door the story bars from the other side while `while` holds (P16.1): no key opens it. */
export const DoorBarSchema = z
  .object({
    door: z.string().regex(/^poi:[a-z0-9-]+\/door:[a-z0-9-]+$/),
    while: ConditionSchema,
  })
  .strict();
export type DoorBar = z.output<typeof DoorBarSchema>;
export const DoorBarsSchema = z.array(DoorBarSchema);

/**
 * A locked door with no key that the story opens (P17.1): unlocked for good once `when` holds (the
 * prayer room's combination set, Dinesh gone). Derived from the flags, so a load reopens it.
 */
export const DoorOpeningSchema = z
  .object({
    door: z.string().regex(/^poi:[a-z0-9-]+\/door:[a-z0-9-]+$/),
    when: ConditionSchema,
  })
  .strict();
export type DoorOpening = z.output<typeof DoorOpeningSchema>;
export const DoorOpeningsSchema = z.array(DoorOpeningSchema);

/**
 * A POI lamp the story switches (P17): on while `on` holds, else off (a prefab's `on` is only its
 * state before the story speaks; the station's dead lamps come on with the generator).
 */
export const LampRuleSchema = z
  .object({
    lamp: z.string().regex(/^poi:[a-z0-9-]+\/light:[a-z0-9-]+$/),
    on: ConditionSchema,
  })
  .strict();
export type LampRule = z.output<typeof LampRuleSchema>;
export const LampRulesSchema = z.array(LampRuleSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  for (const r of list) {
    if (ids.has(r.lamp)) ctx.addIssue({ code: 'custom', message: `two rules for ${r.lamp}` });
    ids.add(r.lamp);
  }
});

/**
 * A combination lock (P17.1, GDD §4 Night 3: "the prayer room behind a combination lock, dates
 * from the tales"): its spot opens the lock overlay; wheels of digits (Devanagari or Latin) open it
 * when they read `code`, which sets `flag` (its click is heard from the spot).
 */
export const CombinationLockSchema = z
  .object({
    id: z.string().regex(/^lock:[a-z0-9-]+$/),
    spot: z.string().regex(/^poi:[a-z0-9-]+\/interactable:[a-z0-9-]+$/),
    code: z.array(z.number().int().min(0).max(9)).min(2).max(6),
    numerals: z.enum(['devanagari', 'latin']),
    flag: z.string().regex(/^flag:/),
  })
  .strict();
export type CombinationLock = z.output<typeof CombinationLockSchema>;
export const CombinationLocksSchema = z.array(CombinationLockSchema);

// --- sequences (P15.3) ------------------------------------------------------------------------

/**
 * One step of a scripted sequence (P15.3), at `at` seconds from its start: any story action, or
 * the sequence's own, which never take the eyes away from the player: `look` nudges the view
 * toward a point over `s` (`strength` of the way), `slow` scales movement and look input (until
 * another `slow` or the end), `fade` takes the screen toward black (1) or back (0) over `s`,
 * `time` sets the clock, `weather` holds a state (`release`: back to the schedule), `spawn` /
 * `despawn` a creature, `director` locks or unlocks the Horror Director.
 */
const at = { at: z.number().nonnegative() };

export const SequenceStepSchema = z.discriminatedUnion('do', [
  SetFlagAction.extend(at).strict(),
  NoteAction.extend(at).strict(),
  VoiceAction.extend(at).strict(),
  ScareAction.extend(at).strict(),
  NishiAction.extend(at).strict(),
  SequenceAction.extend(at).strict(),
  TaleAction.extend(at).strict(),
  HintAction.extend(at).strict(),
  SoundAction.extend(at).strict(),
  TakeAction.extend(at).strict(),
  ReadAction.extend(at).strict(),
  z
    .object({
      ...at,
      do: z.literal('look'),
      target: LookTargetSchema,
      s: z.number().positive(),
      strength: z.number().min(0).max(1).default(0.8),
    })
    .strict(),
  z.object({ ...at, do: z.literal('slow'), scale: z.number().min(0.1).max(1) }).strict(),
  // P17.3–P17.5: the memory and the endings move the player and change what he is.
  z
    .object({
      ...at,
      do: z.literal('teleport'),
      target: LookTargetSchema,
      /** The facing after (degrees, 0 = −z, + turning left). */
      yawDeg: z.number().default(0),
    })
    .strict(),
  /** Vikram at nine (P17.3): a child's eye height and pace, no sprint, no jump. */
  z.object({ ...at, do: z.literal('child'), on: z.boolean() }).strict(),
  /**
   * The memory of 1986 (P17.3): the town's lamps lit, its people alive at their radios, each fading
   * at its own moment over `fadeS` from now; off puts 1997 back.
   */
  z
    .object({
      ...at,
      do: z.literal('memory'),
      on: z.boolean(),
      fadeS: z.number().positive().default(60),
      /** The people alive in colour (the memory) or still shades fading (P17.5: freed). */
      living: z.boolean().default(true),
      /** Every POI lamp lit (the memory) or left as it is. */
      lamps: z.boolean().default(true),
    })
    .strict(),
  /**
   * A still figure the story shows or hides (P17.2–P17.5): the Vetala hanging or clinging, Sharda
   * at her microphone or with a finger to her lips. Shown at `target` facing `yawDeg`.
   */
  z
    .object({
      ...at,
      do: z.literal('figure'),
      figure: z.enum(['vetala-hang', 'vetala-cling', 'sharda-mic', 'sharda-hush']),
      show: z.boolean(),
      target: LookTargetSchema.optional(),
      yawDeg: z.number().default(0),
    })
    .strict()
    .refine((s) => !s.show || s.target, { message: 'a figure shown needs a target' }),
  z
    .object({
      ...at,
      do: z.literal('fade'),
      to: z.number().min(0).max(1),
      s: z.number().nonnegative(),
    })
    .strict(),
  z.object({ ...at, do: z.literal('time'), hhmm: HhmmSchema }).strict(),
  z
    .object({
      ...at,
      do: z.literal('weather'),
      state: z.enum([...WEATHER_IDS, 'release']),
      blendS: z.number().nonnegative().default(10),
    })
    .strict(),
  z
    .object({
      ...at,
      do: z.literal('spawn'),
      creature: z.enum(['chudail', 'pishach']),
      target: LookTargetSchema,
    })
    .strict(),
  z
    .object({
      ...at,
      do: z.literal('despawn'),
      creature: z.enum(['chudail', 'pishach']).optional(),
    })
    .strict(),
  z.object({ ...at, do: z.literal('director'), lock: z.boolean() }).strict(),
]);
export type SequenceStep = z.output<typeof SequenceStepSchema>;

/**
 * A scripted sequence (P15.3): steps on a timeline `lengthS` long. First person always: nothing
 * takes the camera from the player's eyes. A debug skip (and a load that finds it running) applies
 * what lasts (flags, notes, time, weather, creatures) and drops what doesn't (voices, scares,
 * looks, fades, slowdowns).
 */
export const SequenceDefSchema = z
  .object({
    id: z.string().regex(/^sequence:[a-z0-9-]+\.[a-z0-9-]+$/),
    lengthS: z.number().positive(),
    steps: z.array(SequenceStepSchema).min(1),
  })
  .strict()
  .refine((d) => d.steps.every((s) => s.at <= d.lengthS), {
    message: 'every step must start within the sequence',
  });
export type SequenceDef = z.output<typeof SequenceDefSchema>;

export const SequencesSchema = z.array(SequenceDefSchema).superRefine((list, ctx) => {
  const ids = new Set<string>();
  for (const s of list) {
    if (ids.has(s.id)) ctx.addIssue({ code: 'custom', message: `duplicate sequence ${s.id}` });
    ids.add(s.id);
  }
});

// --- chapters (P15.4) -------------------------------------------------------------------------

/**
 * A chapter (P15.4, GDD §4): its night (the clock's; the Epilogue is the morning after Night 5),
 * where a skip or its dawn lands (`start`), where the 23:55 hold lets go (`broadcast`; null: no
 * broadcast, the hold doesn't hold), the Director's profile and the creatures it may bring, the
 * POIs closed this chapter, when it's over (`ends`: its dawn comes) and the flags a skip past it
 * sets. Its card's texts: `en.story.chapters[id]`.
 */
export const ChapterDefSchema = z
  .object({
    id: z.enum(CHAPTER_IDS),
    night: z.number().int().min(0).max(5),
    start: HhmmSchema,
    broadcast: AreaSchema.nullable(),
    director: z.enum(['quiet', 'gentle', 'normal', 'hostile', 'finale']),
    creatures: z.array(z.enum(['chudail', 'pishach', 'nishi'])),
    closed: z.array(z.string().regex(/^poi:/)).default([]),
    ends: ConditionSchema.nullable(),
    skips: z.array(FlagSetSchema).default([]),
  })
  .strict();
export type ChapterDef = z.output<typeof ChapterDefSchema>;

export const ChaptersSchema = z.array(ChapterDefSchema).superRefine((list, ctx) => {
  if (list.map((c) => c.id).join() !== CHAPTER_IDS.join()) {
    ctx.addIssue({
      code: 'custom',
      message: `chapters must be ${CHAPTER_IDS.join(', ')} in order`,
    });
  }
});

// --- the Midnight Broadcast (P15.5) -----------------------------------------------------------

/**
 * A night's Midnight Broadcast (P15.5, GDD §4): its programme, lines through every radio at
 * `at` seconds (the one marked `ownName` is "Vikram Negi": heard with ears open, it takes time
 * and courage, GDD §2.4 rule 1), how long it runs, and the weather the Other Kalaghat holds.
 */
export const BroadcastDefSchema = z
  .object({
    night: z.number().int().min(1).max(5),
    lengthS: z.number().positive(),
    lines: z
      .array(
        z
          .object({
            at: z.number().nonnegative(),
            line: z.string().regex(/^line:/),
            ownName: z.boolean().default(false),
          })
          .strict(),
      )
      .min(1),
    weather: z.enum([...WEATHER_IDS]).default('rain'),
  })
  .strict()
  .refine((b) => b.lines.every((l) => l.at < b.lengthS), 'every line starts within the broadcast')
  .refine((b) => b.lines.filter((l) => l.ownName).length <= 1, 'at most one own name');
export type BroadcastDef = z.output<typeof BroadcastDefSchema>;

// --- riddles (P15.7) --------------------------------------------------------------------------

/**
 * A night's riddle (P15.7, GDD §4.1): the Vetala asks after the broadcast; ghost voices say words
 * on the dial (each on its frequency, heard everywhere while the riddle is open); tuned to one and
 * holding `interact`, the player speaks it. Nights 1–4: one word is the answer (`right`'s truth, or
 * `wrong`'s price). Night 5: `meri` or `uski`, or the silence (`silence`: goads, two Nishi calls
 * in Sharda's voice, then the Third Call for one who carries every tale; for one who doesn't,
 * emptiness).
 */
export const RiddleDefSchema = z
  .object({
    night: z.number().int().min(1).max(5),
    question: z.string().regex(/^line:/),
    right: z.string().regex(/^line:/),
    wrong: z
      .string()
      .regex(/^line:/)
      .optional(),
    words: z
      .array(
        z
          .object({
            word: z.string().regex(/^[a-z]+$/),
            khz: z.number().min(530).max(1600),
            line: z.string().regex(/^line:word-/),
            answer: z.enum(['right', 'wrong', 'meri', 'uski']),
          })
          .strict(),
      )
      .min(2),
    silence: z
      .object({
        afterS: z.number().positive(),
        goads: z.array(z.object({ at: z.number().nonnegative(), line: z.string() }).strict()),
        nishiAt: z.array(z.number().nonnegative()),
        empty: z.string().regex(/^line:/),
        hint: z.string().regex(/^line:/),
        thirdCall: z.array(z.string().regex(/^line:/)).length(3),
        /** Played as he turns to the third call (P17.5: C's prelude plays it instead). */
        mainHoon: z
          .string()
          .regex(/^line:/)
          .optional(),
        tales: z.number().int().min(1).max(25),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (r) => r.night === 5 || r.words.filter((w) => w.answer === 'right').length === 1,
    'nights 1–4 have exactly one right word',
  )
  .refine((r) => r.night !== 5 || r.silence !== undefined, 'the last riddle has its silence');
export type RiddleDef = z.output<typeof RiddleDefSchema>;
