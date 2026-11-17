/**
 * The story's on-screen strings (P15.4), spread into `en.story`: each chapter's card (GDD §4:
 * Devanagari title over its romanization and meaning).
 */
export const enStory = {
  /**
   * The tutorial's key hints (P16.1, the story's `hint` action): a word beside each action's
   * binding glyph, shown a few seconds under the reticle. No text walls.
   */
  hints: {
    moveForward: 'Walk',
    sprint: 'Run',
    crouch: 'Crouch',
    flashlight: 'Torch',
    focusBeam: 'Focus the beam',
    radio: 'Radio',
    tuneUp: 'Tune',
    antenna: 'Antenna',
    coverEars: 'Cover your ears',
    inventory: 'Jhola',
    journal: 'Diary',
    map: 'Map',
    watch: 'Watch',
    interact: 'Use',
  },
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
  /** The endings' cards (P15.9, GDD §5): shown after each ending's dawn, before the credits. */
  endings: {
    a: {
      title: 'Bujh Gaya',
      titleHi: 'बुझ गया',
      meaning: 'Extinguished',
      epilogue:
        'The tower is unmade, and everyone it held goes free. At dawn Vikram sits down on the highway milestone, the radio in his lap hissing static, and does not get up.',
    },
    b: {
      title: 'Nayi Awaaz',
      titleHi: 'नई आवाज़',
      meaning: 'New Voice',
      epilogue:
        'The debt is refinanced. Somewhere else, a small-town relay station keeps a night shift. He leans into the microphone, warm and wry, like his mother.',
    },
    c: {
      title: 'Teesri Pukaar',
      titleHi: 'तीसरी पुकार',
      meaning: 'The Third Call',
      epilogue:
        'Sharda gives herself in her son’s place, and the tree lets go of everything it held. She reads all 1,914 names as a memorial, his last, like a blessing. The monsoon breaks.',
    },
    secret: {
      title: 'Haan',
      titleHi: 'हाँ',
      meaning: 'Yes',
      epilogue: 'He answered. Something old walks out of the bargad wearing his name.',
    },
  },
  /** After the credits of the true ending (GDD §5). */
  postCredits:
    'Far away, at midnight, a transistor radio on a tea stall clicks on, in a voice that is many voices slightly out of sync.',
  endingContinue: 'Continue',
  /** The ending card's label for screen readers. */
  endingLabel: 'The ending: {title}',
} as const;
