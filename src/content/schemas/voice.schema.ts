import { z } from 'zod';
import { en } from '../strings/en';

const SPEAKER_IDS = Object.keys(en.subtitles.speakers) as [string, ...string[]];
const TEXT_KEYS = Object.keys(en.subtitles.lines) as [string, ...string[]];

/**
 * A voice line (P9.7, GDD §10–§11): its recording, its speaker and its subtitles: timed cues
 * (texts are keys into `en.subtitles.lines`), or one `subtitle` for the whole line (the voice
 * script's English, P15.8b), shown while it plays. Speaker names are `en.subtitles.speakers`. A
 * line whose recording isn't built yet plays placeholder audio (P15.8b).
 */
export const VoiceLineSchema = z
  .object({
    id: z.string().regex(/^line:[a-z0-9-]+$/),
    /** The recording (`assets/manifest.json`, `vo/…`), built or still to come. */
    asset: z.string().regex(/^vo\/[a-z0-9-]+$/),
    speaker: z.enum(SPEAKER_IDS),
    /** When each cue shows, s from the line's start. */
    cues: z
      .array(
        z
          .object({
            fromS: z.number().nonnegative(),
            untilS: z.number().positive(),
            text: z.enum(TEXT_KEYS),
          })
          .refine((c) => c.fromS < c.untilS, 'a cue ends after it starts'),
      )
      .default([]),
    subtitle: z.string().min(1).optional(),
  })
  .refine((l) => l.cues.length > 0 || l.subtitle !== undefined, 'a line needs cues or a subtitle');

export const VoiceLinesSchema = z.array(VoiceLineSchema);
export type VoiceLineDef = z.output<typeof VoiceLineSchema>;
