/**
 * The story's on-screen strings (P15.4), spread into `en.story`: each chapter's card (GDD §4:
 * Devanagari title over its romanization and meaning).
 */
export const enStory = {
  chapters: {
    prologue: {
      kicker: 'Prologue',
      kickerHi: 'आरंभ',
      title: 'Sanket',
      titleHi: 'संकेत',
      meaning: 'Signal',
    },
    n1: { kicker: 'Night 1', kickerHi: 'रात १', title: 'Shor', titleHi: 'शोर', meaning: 'Noise' },
    n2: {
      kicker: 'Night 2',
      kickerHi: 'रात २',
      title: 'Chitthiyan',
      titleHi: 'चिट्ठियाँ',
      meaning: 'Letters',
    },
    n3: {
      kicker: 'Night 3',
      kickerHi: 'रात ३',
      title: 'Kothi',
      titleHi: 'कोठी',
      meaning: 'The Mansion',
    },
    n4: {
      kicker: 'Night 4',
      kickerHi: 'रात ४',
      title: 'Kaal Ghat',
      titleHi: 'काल घाट',
      meaning: 'The Cremation Ghat',
    },
    n5: {
      kicker: 'Night 5',
      kickerHi: 'रात ५',
      title: 'Aadhi Raat',
      titleHi: 'आधी रात',
      meaning: 'Midnight',
    },
    epilogue: {
      kicker: 'Epilogue',
      kickerHi: 'उपसंहार',
      title: 'Bhor',
      titleHi: 'भोर',
      meaning: 'Dawn',
    },
  },
} as const;
