/**
 * The documents reader's UI strings (P11.6), spread into `en.documents`. Its own file so the
 * reader's work and the jhola's don't edit one table at once. The papers' own text is content
 * (`content/documents/`), in both scripts; these are the reader's labels around it. A label that
 * switches to Hindi is written in Hindi (GDD §11: labels are bilingual).
 */
export const enDocuments = {
  title: 'Letters',
  /** The folder's name in the town's own word, under the English one. */
  titleHi: 'चिट्ठियाँ',
  empty: 'Nothing filed yet. The papers you keep are put away here.',
  close: 'Close',
  back: 'Back to the letters',
  /** The script toggle, by the script it switches to. */
  show: { en: 'Show in English', hi: 'हिंदी में देखें' },
  /** On a translation, in its own script, by the script the page was written in. */
  translated: { hi: 'Translated from the Hindi', en: 'अंग्रेज़ी से अनुवाद' },
  /** How each paper was made: the folder says it in words (not only by look). */
  styles: { handwritten: 'Handwritten', typed: 'Typed', printed: 'Printed' },
  hints: {
    keyboard: {
      folder: '↑ ↓ to choose · Enter to read · Esc to close',
      sheet: 'L to switch script · ↑ ↓ to scroll · Backspace for the letters · Esc to close',
    },
    gamepad: {
      folder: 'D-pad to choose · A to read · B to close',
      sheet: 'X to switch script · D-pad to scroll · B for the letters',
    },
  },
} as const;
