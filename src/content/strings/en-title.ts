/**
 * The title screen (GDD §11: a radio on a rainy windowsill; tuning the dial selects), its dial
 * menu (the pause menu's too, P12.7), the slot list and the credits (P12.5).
 */
export const enTitle = {
  /**
   * The stations, printed on the dial in Devanagari over English (GDD §11: bilingual). *Load*,
   * *Settings* and *Credits* keep their English words, written as a Hindi speaker says them.
   */
  menu: {
    newGame: { hi: 'नया खेल', en: 'New Game' },
    continue: { hi: 'जारी रखें', en: 'Continue' },
    load: { hi: 'लोड', en: 'Load' },
    settings: { hi: 'सेटिंग्स', en: 'Settings' },
    credits: { hi: 'क्रेडिट्स', en: 'Credits' },
  },
  noSaves: 'No saves yet',
  /** A new version waiting in the offline cache (P19.4): Restart loads it; saves stay. */
  update: {
    ready: 'A new version of Dead Signal is ready. Your saves are kept.',
    restart: 'Restart',
    later: 'Later',
  },
  back: 'Back',
  dismiss: 'OK',
  /** The dial menu (`ui/menu/DialMenu.tsx`). */
  dial: {
    label: 'Radio dial',
    /** Read once with the dial (screen readers); the dial itself shows no instructions. */
    hint: 'Tune with the arrow keys, the mouse wheel or the knob. Enter chooses.',
    /** The scale's band, and its numerals in tens of kHz as old sets print them. */
    band: 'MW',
  },
  /** The set on the sill: a fictional maker (GDD §2.2, §14: fictional brands only). */
  radio: {
    maker: 'नीलगगन',
    makerLatin: 'Nilgagan',
    model: 'Valve 7 · MW / SW',
  },
  /** The slot list (`ui/saves/SlotList.tsx`): the title's Load, the shrine's save (P12.4). */
  slots: {
    loadTitle: 'Load a game',
    saveTitle: 'Save to a slot',
    /** Load mode with nothing to load. */
    none: 'No saves yet. A Deep Sthaan shrine’s diya keeps one.',
    slot: 'Slot {n}',
    autosave: 'Autosave',
    prologue: 'Prologue',
    night: 'Night {n}',
    /** An older save without a chapter in its meta. */
    unknownChapter: 'Saved game',
    empty: 'Empty',
    damaged: 'Damaged save',
    damagedLoad: 'Can’t be read. Choosing it sets it aside, safely.',
    damagedSave: 'Can’t be read. Saving here replaces it.',
    savedAt: 'Saved {date}',
    hint: '↑ ↓ to choose · Enter to load · Esc to go back',
    hintSave: '↑ ↓ to choose · Enter to save · Esc to go back',
  },
  credits: {
    title: 'Credits',
    game: 'Dead Signal',
    tagline: 'Monsoon 1997. Kalaghat, a hill town that vanished in one night.',
    /** Who made the game (the owner's line, M12.2). */
    madeBy: 'A game by Arunish Rajput',
    /** `{version}`: the release and its build, e.g. `1.0.0 (build 1a2b3c4)` (P19.3). */
    version: 'Version {version}',
    loading: 'Reading the credits…',
    failed:
      'The list of third-party assets couldn’t be read. It ships with the game as credits.json.',
    libraries: 'Built with',
    /** Asset sections by license, in this order; a license not listed here gets its own name. */
    licenses: {
      'OFL-1.1': 'Fonts (SIL Open Font License 1.1)',
      CC0: 'Models, textures, skies and sounds (CC0, public domain)',
      ElevenLabs: 'Voices (ElevenLabs Eleven v4, a paid plan’s commercial licence)',
      Own: 'Made for Dead Signal',
    },
    /** The libraries the game runs on, with their licenses. */
    stack: {
      three: { name: 'three.js', by: 'mrdoob and contributors', license: 'MIT' },
      react: { name: 'React', by: 'Meta and contributors', license: 'MIT' },
      fiber: { name: 'React Three Fiber', by: 'Poimandres', license: 'MIT' },
      rapier: { name: 'Rapier', by: 'Dimforge', license: 'Apache-2.0' },
      reactRapier: { name: 'react-three-rapier', by: 'Poimandres', license: 'MIT' },
      zustand: { name: 'zustand', by: 'Poimandres', license: 'MIT' },
      zod: { name: 'Zod', by: 'Colin McDonnell and contributors', license: 'MIT' },
      idbKeyval: { name: 'idb-keyval', by: 'Jake Archibald', license: 'Apache-2.0' },
      simplexNoise: { name: 'simplex-noise', by: 'Jonas Wagner', license: 'MIT' },
      navcat: { name: 'navcat', by: 'Isaac Mason', license: 'MIT' },
      meshopt: { name: 'meshoptimizer', by: 'Arseny Kapoulkine', license: 'MIT' },
      basis: { name: 'Basis Universal', by: 'Binomial', license: 'Apache-2.0' },
    },
    /** After the assets, before the sign-off (P19.3): what the game does with your data, and the
     * libraries' license texts (`third-party-licenses.txt`, written by the build). */
    about: {
      heading: 'About',
      privacy:
        'Dead Signal runs entirely in your browser. It collects nothing and sends nothing anywhere: your saves and settings stay in this browser, on this device, and clearing this site’s data deletes them.',
      licenses: 'The full licence text of every library the game runs on:',
      licensesLink: 'third-party-licenses.txt',
    },
    /** The roll's last line: the set signs off. */
    signOff: 'Thank you for listening.',
    hint: 'Esc or Back to return',
  },
} as const;
