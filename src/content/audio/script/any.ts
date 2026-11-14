import type { ScriptLineInput } from '../../schemas/voice-script.schema';

/**
 * Lines any night can use: the pipeline's sample, the Nishi's calls (GDD §7.9), the register loop
 * (GDD §10) and the real-midnight remark (GDD §5).
 */
export const ANY_LINES: readonly ScriptLineInput[] = [
  {
    id: 'line:sample-sharda',
    speaker: 'sharda',
    chapter: 'any',
    hi: 'नमस्कार, कालाघाट। चाय गरम रखिए, बारिश लंबी है।',
    roman: 'Namaskar, Kalaghat. Chai garam rakhiye, baarish lambi hai.',
    en: 'Good evening, Kalaghat. Keep your tea hot; it’s going to be a long rain.',
    direction: 'Sharda on air in 1985: warm, wry, close to the mic, a smile in it.',
    radio: false,
    use: 'Pipeline sample and casting check (MANUAL_SETUP M15.1); not placed in the game',
  },
];
