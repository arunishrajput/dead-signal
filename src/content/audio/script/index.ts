import type { ScriptLine } from '../../schemas/voice-script.schema';
import { parseVoiceScript } from '../../schemas/voice-script.schema';
import { ANY_LINES } from './any';

/**
 * The voice script (P15.8, GDD §10): every spoken line, validated at load (unique ids). The
 * casting table is `../voices.ts`; `docs/VOICE_SCRIPT.md` is rendered from both.
 */
export const VOICE_SCRIPT: readonly ScriptLine[] = parseVoiceScript([...ANY_LINES], []);
