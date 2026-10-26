import { z } from 'zod';
import { en } from '../strings/en';

const SPEAKER_IDS = Object.keys(en.subtitles.speakers) as [string, ...string[]];
const TEXT_KEYS = Object.keys(en.subtitles.lines) as [string, ...string[]];

/**
 * A voice line (P9.7, GDD §10–§11): its recording, its speaker and its subtitle cues. Cue texts
 * and speaker names are keys into the strings table (`en.subtitles`), so translations stay apart.
 */
export const VoiceLineSchema = z.object({
  id: z.string().regex(/^line:[a-z0-9-]+$/),
  /** The recording (`assets/manifest.json`, `vo/…`). */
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
    .min(1),
});

export const VoiceLinesSchema = z.array(VoiceLineSchema);
export type VoiceLineDef = z.output<typeof VoiceLineSchema>;
