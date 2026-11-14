/**
 * Line ids the game's systems reference (P15.8 brief; P15.8b wires them): the midnight broadcasts,
 * the riddles and their answer words, the Third Call, the Nishi, the register loop, the endings and
 * the pipeline's sample. The script must hold every one (`parseVoiceScript` checks it).
 */

const NIGHTS = [1, 2, 3, 4, 5] as const;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

/** The words the riddles want (GDD §4.1): Naam, Awaaz, Saans, Raaz; Meri / Uski for Night 5. */
export const RIDDLE_ANSWER_WORDS = ['naam', 'awaaz', 'saans', 'raaz', 'meri', 'uski'] as const;

export const CONTRACT_LINE_IDS: readonly string[] = [
  // Midnight broadcasts (GDD §4): intro, four names from the register, outro; and his name.
  ...NIGHTS.flatMap((n) => [
    `line:n${n}-broadcast-intro`,
    ...range(4).map((k) => `line:n${n}-broadcast-name-${k}`),
    `line:n${n}-broadcast-outro`,
  ]),
  'line:broadcast-name-vikram',
  // Riddles (GDD §4.1): the question and the truth a right answer earns; a wrong one's cost.
  ...NIGHTS.flatMap((n) => [`line:n${n}-riddle`, `line:n${n}-riddle-right`]),
  ...range(4).map((n) => `line:n${n}-riddle-wrong`),
  ...RIDDLE_ANSWER_WORDS.map((w) => `line:word-${w}`),
  // The last riddle's silence (GDD §5).
  ...range(3).map((k) => `line:n5-goad-${k}`),
  'line:n5-empty',
  'line:n5-silence-hint',
  // The Third Call (GDD §2.4 rule 3, §5 ending C).
  ...range(3).map((k) => `line:third-call-${k}`),
  'line:sharda-main-hoon',
  // The Nishi (GDD §7.9; P14.5's ids, plus his own voice).
  ...(['sharda', 'bhola', 'jaiswal', 'vikram'] as const).flatMap((s) =>
    range(2).map((k) => `line:nishi-${s}-${k}`),
  ),
  // The register loop (GDD §10).
  ...range(8).map((k) => `line:register-${k}`),
  // Endings (GDD §5).
  ...range(3).map((k) => `line:ending-a-${k}`),
  ...range(3).map((k) => `line:ending-b-${k}`),
  ...range(4).map((k) => `line:ending-c-${k}`),
  ...range(2).map((k) => `line:ending-secret-${k}`),
  'line:post-credits-1',
  'line:real-midnight-1',
  // The pipeline's end-to-end sample (generated first, MANUAL_SETUP M15.1).
  'line:sample-sharda',
];
