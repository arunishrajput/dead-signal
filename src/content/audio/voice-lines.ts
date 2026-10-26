import { VoiceLinesSchema } from '../schemas/voice.schema';

/**
 * Voice lines (P9.7). For now two test lines for the voice, radio and subtitle pipeline, from
 * Kenney's CC0 Voiceover Pack; the story's ~250 lines arrive with P15's ElevenLabs pass (ADR-0009).
 * Cues linger a little past the speech, for reading.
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
]);
