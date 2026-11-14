import type { RiddleDef } from '../schemas/narrative.schema';
import { RiddleDefSchema } from '../schemas/narrative.schema';

/**
 * The five riddles (P15.7, GDD §4.1): the answers Naam, Awaaz, Saans, Raaz; the last unanswerable
 * (Meri, Uski, or silence). Each night's words sit on MW channels (9 kHz apart, 531 + 9k) away
 * from the stations; the decoys are the script's other words.
 */
const words = (pairs: readonly (readonly [string, number, 'right' | 'wrong'])[]) =>
  pairs.map(([word, khz, answer]) => ({ word, khz, line: `line:word-${word}`, answer }));

export const RIDDLES: readonly RiddleDef[] = RiddleDefSchema.array().parse([
  {
    night: 1,
    question: 'line:n1-riddle',
    right: 'line:n1-riddle-right',
    wrong: 'line:n1-riddle-wrong',
    words: words([
      ['naam', 612, 'right'],
      ['paani', 783, 'wrong'],
      ['ghar', 1089, 'wrong'],
      ['raat', 1350, 'wrong'],
    ]),
  },
  {
    night: 2,
    question: 'line:n2-riddle',
    right: 'line:n2-riddle-right',
    wrong: 'line:n2-riddle-wrong',
    words: words([
      ['chitthi', 657, 'wrong'],
      ['awaaz', 828, 'right'],
      ['aag', 1116, 'wrong'],
      ['mitti', 1395, 'wrong'],
    ]),
  },
  {
    night: 3,
    question: 'line:n3-riddle',
    right: 'line:n3-riddle-right',
    wrong: 'line:n3-riddle-wrong',
    words: words([
      ['maa', 594, 'wrong'],
      ['dhuaan', 855, 'wrong'],
      ['saans', 1143, 'right'],
      ['paani', 1377, 'wrong'],
    ]),
  },
  {
    night: 4,
    question: 'line:n4-riddle',
    right: 'line:n4-riddle-right',
    wrong: 'line:n4-riddle-wrong',
    words: words([
      ['raat', 639, 'wrong'],
      ['ghar', 900, 'wrong'],
      ['aag', 1062, 'wrong'],
      ['raaz', 1323, 'right'],
    ]),
  },
  {
    night: 5,
    question: 'line:n5-riddle',
    right: 'line:n5-riddle-right',
    words: [
      { word: 'meri', khz: 666, line: 'line:word-meri', answer: 'meri' },
      { word: 'uski', khz: 1224, line: 'line:word-uski', answer: 'uski' },
    ],
    silence: {
      afterS: 45,
      goads: [
        { at: 10, line: 'line:n5-goad-1' },
        { at: 22, line: 'line:n5-goad-2' },
        { at: 34, line: 'line:n5-goad-3' },
      ],
      nishiAt: [14, 28],
      empty: 'line:n5-empty',
      hint: 'line:n5-silence-hint',
      thirdCall: ['line:third-call-1', 'line:third-call-2', 'line:third-call-3'],
      mainHoon: 'line:sharda-main-hoon',
      tales: 25,
    },
  },
]);
