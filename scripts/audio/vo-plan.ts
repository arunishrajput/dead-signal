/**
 * The generator's pure core (P15.8): what a line costs, how a take is keyed in the cache, which
 * lines a run touches, and whether the account's quota covers them. No network, no files.
 */
import type { ScriptLine } from '../../src/content/schemas/voice-script.schema.ts';
import { ttsText } from '../../src/content/schemas/voice-script.schema.ts';

/** Characters ElevenLabs bills for a line: its text as sent (tags and Hindi), by code point. */
export function lineCost(line: Pick<ScriptLine, 'hi' | 'tags'>): number {
  return [...ttsText(line)].length;
}
