import { VoiceLinesSchema } from '../schemas/voice.schema';
import { VOICE_SCRIPT } from './script';

/**
 * Voice lines (P9.7; the story's since P15.8b). Two test lines for the voice, radio and subtitle
 * pipeline (Kenney's CC0 Voiceover Pack), then every line of the voice script (ADR-0009): its
 * recording is `vo/<slug>` once generated and built (`pnpm vo:generate`, `pnpm vo:process`), its
 * subtitle the script's English; until the recording exists the voice system plays placeholder
 * audio of the right length, so the story runs with subtitles from day one.
 */
export const VOICE_LINES = VoiceLinesSchema.parse([
  {
    id: 'line:test-hurry-up',
    asset: 'vo/test-hurry-up-01',
    speaker: 'voice',
    cues: [{ fromS: 0, untilS: 1.6, text: 'test-hurry-up' }],
  },
  {
    id: 'line:test-backup',
    asset: 'vo/test-backup-01',
    speaker: 'voice',
    cues: [{ fromS: 0, untilS: 1.8, text: 'test-backup' }],
  },
  ...VOICE_SCRIPT.map((l) => ({
    id: l.id,
    asset: `vo/${l.id.slice('line:'.length)}`,
    speaker: l.speaker,
    subtitle: l.en,
  })),
]);
