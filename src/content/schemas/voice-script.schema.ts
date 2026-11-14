import { z } from 'zod';

/**
 * The voice script (P15.8, GDD §10, ADR-0009): every spoken line of the story as data, with its
 * speaker, its Hindi as spoken, its English subtitle and how it's delivered, plus the casting table
 * that turns a speaker into an ElevenLabs voice. `docs/VOICE_SCRIPT.md` is rendered from this data
 * (`scripts/audio/vo-doc.ts`) and the generator (`scripts/audio/generate-vo.ts`) reads it.
 */

/**
 * Who speaks. The Vetala wears Sharda's voice (GDD §3); the ghosts are the town's voices on the
 * dial (tales, riddle words, the phones); Bhairav is the patriarch on his private recordings.
 */
export const SPEAKERS = [
  'sharda',
  'vetala',
  'bhola',
  'jaiswal',
  'vikram',
  'child-vikram',
  'dinesh',
  'announcer',
  'ghost',
  'kamini',
  'ghost-man',
  'ghost-child',
  'bhairav',
] as const;
export type SpeakerId = (typeof SPEAKERS)[number];

/** Where a line belongs (GDD §4); `any` for lines every night can use (words, Nishi, register). */
export const CHAPTERS = ['prologue', 'n1', 'n2', 'n3', 'n4', 'n5', 'epilogue', 'any'] as const;
export type ChapterId = (typeof CHAPTERS)[number];

/** Eleven v4 audio tags: one or more bracketed English cues, e.g. `[whispering]`. */
const TAGS = /^\[[a-z][a-z ,'-]*\](?: \[[a-z][a-z ,'-]*\])*$/;

export const ScriptLineSchema = z.object({
  id: z.string().regex(/^line:[a-z0-9-]+$/),
  speaker: z.enum(SPEAKERS),
  chapter: z.enum(CHAPTERS),
  /** As spoken (Devanagari; Hinglish words as they're said). What ElevenLabs reads. */
  hi: z.string().min(1),
  /** Romanized, for readers of the doc (optional). */
  roman: z.string().optional(),
  /** The English subtitle. */
  en: z.string().min(1),
  /** Delivery note for the actor/TTS (pace, emotion, whisper…). */
  direction: z.string().optional(),
  /**
   * Eleven v4 audio tags put before `hi` when generating (v4 has no style slider; its tags are how
   * a line is directed). Never shown to players; an owner's recording ignores them.
   */
  tags: z
    .string()
    .regex(TAGS, 'tags are bracketed lowercase cues: [whispering] [slowly]')
    .optional(),
  /**
   * Played through the radio's AM chain in the game. No baked radio variant: the chain is live DSP
   * (GDD §12, `engine/audio/dsp`), so one clean recording serves both.
   */
  radio: z.boolean(),
  /** Where the game uses it (one short phrase: "N1 broadcast, name 3"). */
  use: z.string(),
});
export type ScriptLine = z.output<typeof ScriptLineSchema>;
export type ScriptLineInput = z.input<typeof ScriptLineSchema>;

/** The text ElevenLabs reads for a line: its tags, then the Hindi (pure). */
export function ttsText(line: Pick<ScriptLine, 'hi' | 'tags'>): string {
  return line.tags === undefined ? line.hi : `${line.tags} ${line.hi}`;
}

/** The file name a line's recordings use: its id without `line:` (`vo/<slug>` in the manifest). */
export function lineSlug(id: string): string {
  if (!id.startsWith('line:')) throw new Error(`not a line id: ${id}`);
  return id.slice('line:'.length);
}

/** One speaker's ElevenLabs voice (ADR-0009: Voice Library or Voice Design; no cloned people). */
export const VoiceCastSchema = z.object({
  /** The ElevenLabs voice id. */
  voiceId: z.string().regex(/^[A-Za-z0-9]{20}$/),
  /** The voice's Voice Library name, for the credits. */
  voiceName: z.string().min(1),
  model: z.literal('eleven_v4'),
  settings: z.object({
    /** 0–1; lower lets the delivery vary more between takes. */
    stability: z.number().min(0).max(1),
    /** 0–1; how tightly it holds the voice's timbre. */
    similarityBoost: z.number().min(0).max(1),
    /** 0–1; Eleven v4 has no style control, so 0 (sent only when > 0). */
    style: z.number().min(0).max(1),
    speakerBoost: z.boolean(),
  }),
  /** Why this voice, and what the owner should listen for. */
  note: z.string().min(1),
});
export type VoiceCast = z.output<typeof VoiceCastSchema>;

/** Every speaker is cast (a record over the enum demands every key). */
export const VoicesSchema = z.record(z.enum(SPEAKERS), VoiceCastSchema);

/** The whole script: valid lines, unique ids, and every id in `required` present. */
export function parseVoiceScript(
  lines: readonly ScriptLineInput[],
  required: readonly string[],
): readonly ScriptLine[] {
  const parsed = z.array(ScriptLineSchema).parse(lines);
  const seen = new Set<string>();
  const duplicates = parsed.filter((l) => seen.has(l.id) || !seen.add(l.id)).map((l) => l.id);
  if (duplicates.length > 0) throw new Error(`duplicate voice line ids: ${duplicates.join(', ')}`);
  const missing = required.filter((id) => !seen.has(id));
  if (missing.length > 0) throw new Error(`voice script lacks ${missing.join(', ')}`);
  return parsed;
}
