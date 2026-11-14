import type { ScriptLine } from '../../schemas/voice-script.schema';
import { parseVoiceScript } from '../../schemas/voice-script.schema';
import { ANY_LINES } from './any';
import { BROADCAST_LINES } from './broadcasts';
import { CONTRACT_LINE_IDS } from './contract';
import { ENDING_LINES } from './endings';
import { NIGHT1_LINES } from './night1';
import { NIGHT2_LINES } from './night2';
import { NIGHT3_LINES } from './night3';
import { NIGHT4_LINES } from './night4';
import { NIGHT5_LINES } from './night5';
import { PROLOGUE_LINES } from './prologue';
import { RIDDLE_LINES } from './riddles';
import { TALES_EARLY } from './tales-early';
import { TALES_LATE } from './tales-late';

export { CONTRACT_LINE_IDS, RIDDLE_ANSWER_WORDS } from './contract';

/**
 * The voice script (P15.8, GDD §10): every spoken line, in story order, validated at load (unique
 * ids, every contract id present). The casting table is `../voices.ts`; `docs/VOICE_SCRIPT.md` is
 * rendered from both (`node scripts/audio/vo-doc.ts`).
 */
export const VOICE_SCRIPT: readonly ScriptLine[] = parseVoiceScript(
  [
    ...PROLOGUE_LINES,
    ...NIGHT1_LINES,
    ...NIGHT2_LINES,
    ...NIGHT3_LINES,
    ...NIGHT4_LINES,
    ...NIGHT5_LINES,
    ...BROADCAST_LINES,
    ...RIDDLE_LINES,
    ...TALES_EARLY,
    ...TALES_LATE,
    ...ENDING_LINES,
    ...ANY_LINES,
  ],
  CONTRACT_LINE_IDS,
);
