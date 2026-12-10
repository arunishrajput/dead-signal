import { enDocuments } from './en-documents';
import { enJhola } from './en-jhola';
import { enJournal } from './en-journal';
import { enMap } from './en-map';
import { enSettings } from './en-settings';
import { enStory } from './en-story';
import { enTitle } from './en-title';

/**
 * English UI strings (CONVENTIONS §7). Components read text by key from here, never inline.
 * Other languages mirror this shape (`satisfies StringTable`).
 */
export const en = {
  boot: {
    title: 'Dead Signal',
    checking: 'Checking your browser…',
    warningTitle: 'Before you tune in',
    // GDD §14: the content warning covers these themes.
    content:
      'Dead Signal is a psychological horror game, with jump scares and sudden loud sounds. It deals with death, disease, the endangerment of children and themes close to suicide.',
    photosensitivity:
      'It also contains flashing lights and sudden bright flashes, such as lightning, that may affect people with photosensitive epilepsy.',
    photosensitivityToggle: 'Soften flashes and strobes (photosensitivity mode)',
    photosensitivityHint: 'You can change this later in Settings.',
    headphones: 'Best played with headphones, in the dark.',
    continue: 'Continue',
  },
  loading: {
    title: 'Tuning in…',
    steps: {
      code: 'Loading the game',
      renderer: 'Starting the renderer',
      world: 'Building the world',
      shaders: 'Preparing shaders',
      firstFrame: 'Almost there',
    },
    begin: 'Click to begin',
    controls: 'Mouse to look · Esc to pause',
    /** Shown while a game loads, one at a time (P12.7): lore and quiet hints, no spoilers. */
    tips: [
      'Kalaghat emptied in a single night in August 1986. The relay tower still broadcasts at midnight.',
      'Light the diya at a Deep Sthaan, a roadside shrine, to save your way.',
      'Bhola’s map shows only the places you have found, and you only near a landmark.',
      'Iron nailed into a door frame, a line of salt, a lit diya: small things, but they hold for a while.',
      'Her feet are turned backwards. Her footprints point the way she came from.',
      'Some voices can only take what is heard. Hold V to cover your ears.',
      'The radio’s antenna finds where a signal comes from. Hold R and turn slowly.',
      'A demon calls a name only twice.',
      'A dying torch can be shaken back to full for a few seconds: press F rapidly.',
      'Fresh cells go into the torch or the radio from the jhola (Tab).',
      'Heavy rain softens your footsteps. Tin and glass underfoot do the opposite.',
      'In 1997 there are no mobile phones here. There is a PCO booth at Bhola’s dhaba.',
    ],
  },
  dead: {
    title: { hi: 'अँधेरा', en: 'The night took you' },
    // Bilingual like the title's dial (P18.7): Devanagari over small English capitals.
    retry: { hi: 'फिर से', en: 'Try again' },
    retryHint: 'From your last save, or the start if you haven’t saved.',
    load: { hi: 'लोड', en: 'Load a save' },
    quit: { hi: 'वापस', en: 'Quit to title' },
  },
  saves: {
    /** The title says this once after a load went back to it (PRD §6.4: never silently). */
    damaged:
      'That save couldn’t be read. It has been set aside, not deleted; your other saves are safe.',
    empty: 'That save slot is empty.',
    /** A Deep Sthaan's slot list (P12.4). `{slot}` the slot's name. */
    shrine: {
      saving: 'The diya flickers…',
      saved: 'Saved to {slot}. The diya burns on.',
      failed: 'Couldn’t save: {error}',
      back: 'Back',
    },
  },
  pause: {
    title: 'Paused',
    /** The pause dial's stations (GDD §11: the menu is the radio dial, over static). */
    menu: {
      resume: { hi: 'चालू रखें', en: 'Resume' },
      settings: { hi: 'सेटिंग्स', en: 'Settings' },
      load: { hi: 'लोड', en: 'Load' },
      quit: { hi: 'बंद करें', en: 'Quit to title' },
    },
    hint: 'Esc to resume',
    quitConfirm: 'Quit to the title? Anything since your last save is lost.',
    quitYes: 'Quit',
    quitNo: 'Stay',
  },
  fatal: {
    title: 'Something went wrong',
    body: 'Dead Signal hit an error it can’t recover from. Your saved progress is safe.',
    reload: 'Reload',
    details: 'Technical details (useful for a bug report)',
  },
  unsupported: {
    title: 'Dead Signal can’t run in this browser',
    body: 'It needs a few things this browser doesn’t provide:',
    missing: {
      graphics: 'Hardware-accelerated 3D graphics (WebGPU or WebGL 2)',
      wasm: 'WebAssembly',
    },
    hint: 'Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration turned on.',
  },
  subtitles: {
    /** Shown before a line heard through the radio (GDD §11: a [radio] tag). */
    radio: 'radio',
    /** Speaker names by speaker id (`content/audio/voice-lines.ts`). */
    speakers: {
      voice: 'A voice',
      sharda: 'Sharda',
      // The Vetala wears her voice (GDD §3): the subtitle never says which it is.
      vetala: 'Sharda’s voice',
      bhola: 'Bhola Kaka',
      jaiswal: 'Jaiswal-ji',
      vikram: 'Vikram',
      'child-vikram': 'Vikram (9)',
      dinesh: 'Dinesh Rawat',
      announcer: 'Announcer',
      ghost: 'A voice',
      'ghost-man': 'A man’s voice',
      'ghost-child': 'A child’s voice',
      kamini: 'Kamini',
      bhairav: 'Thakur Bhairav Singh',
    },
    /**
     * Subtitle texts by cue key: P9.7's test lines. The story's lines carry their own subtitle
     * (the voice script's English, `content/audio/script/`).
     */
    lines: {
      'test-hurry-up': 'Hurry up.',
      'test-backup': 'Call for backup.',
    },
  },
  /** Items by slug (`content/items/items.ts`; the Devanagari name is the item's own `nameHi`). */
  items: {
    torch: {
      name: 'Torch',
      description:
        'A steel two-cell torch, its reflector scratched. A cell lasts about six minutes.',
    },
    radio: {
      name: 'Transistor radio',
      description: 'A two-band set, MW and SW. The needle still twitches when it finds something.',
    },
    cell: {
      name: 'Torch cell',
      description: 'A fat D-size cell. It fits the torch or the radio.',
    },
    matches: {
      name: 'Matchbox',
      description: 'A matchbox gone soft at the corners. Ten sticks, if they still strike.',
    },
    diya: {
      name: 'Diya',
      description: 'An empty clay lamp, its wick dry. It needs oil.',
    },
    'diya-filled': {
      name: 'Diya, filled',
      description: 'A clay lamp with oil and a twisted cotton wick. Set it down and light it.',
    },
    oil: {
      name: 'Mustard oil',
      description: 'A small bottle of mustard oil, enough for three lamps.',
    },
    salt: {
      name: 'Salt pouch',
      description: 'Coarse salt in a cloth pouch, enough for three lines across a doorway.',
    },
    nail: {
      name: 'Iron nail',
      description: 'A long nail, rusted black. The old women say she cannot cross iron.',
    },
    'key-dhaba-back-room': {
      name: 'Back-room key',
      description: 'A small brass key on a loop of string, from Bhola’s dhaba.',
    },
    'fuse-wire': {
      name: 'Fuse wire',
      description: 'A card of tinned copper fuse wire from Bisht’s bench. Fifteen amps, it says.',
    },
    payal: {
      name: 'Payal',
      description: 'A child’s silver anklet. Most of its bells are gone.',
    },
    mashaal: {
      name: 'Mashaal',
      description:
        'A bamboo staff with oily rag bound round its head. A pyre’s embers would light it.',
    },
    diesel: {
      name: 'Diesel',
      description: 'A jerrycan, a third full. It sloshes. It smells of the station.',
    },
    'crank-handle': {
      name: 'Starting handle',
      description:
        'An iron crank with a worn wooden grip, the kind a diesel engine is started with.',
    },
    'key-relay-gate': {
      name: 'Station keys',
      description:
        'A ring of keys on a brass tag stamped जन वाणी. One is for the wicket by the gate.',
    },
  },
  /** A combination lock (P17.1): the haveli's prayer room. */
  lock: {
    label: 'Combination lock',
    wheel: 'Wheel {n}',
    up: 'Turn up',
    down: 'Turn down',
    opened: 'It springs open.',
    keys: '← → a wheel · ↑ ↓ turn it · Esc to step back',
  },
  /** The examine view (P11.5). */
  examine: {
    hint: 'Drag or use the arrow keys to turn · Scroll or + / − to look closer · R to reset',
    close: 'Put it back',
    /** Found details by `<item slug>-<detail id>`. */
    details: {
      'payal-inscription': 'Scratched inside the band in careful letters: लाडो, १९७९.',
    },
  },
  /** The radio's dial (P11.7). */
  radio: {
    band: 'MW',
    off: 'off',
    antenna: 'ANT',
    /** The dial's label for screen readers: {freq} kHz, {signal} % (or off). */
    label: 'Radio, {freq} kilohertz, signal {signal} percent',
    labelOff: 'Radio, switched off, {freq} kilohertz',
    khz: 'kHz',
  },
  /** The jhola (P11.4, `en-jhola.ts`). */
  jhola: enJhola,
  /** The documents reader (P11.6, `en-documents.ts`). */
  documents: enDocuments,
  /** Bhola's map and the wristwatch (P11.8, `en-map.ts`). */
  map: enMap,
  /** Vikram's diary: objectives, tales, notes (P15.1, `en-journal.ts`). */
  journal: enJournal,
  /** The story's cards (P15.4, `en-story.ts`). */
  story: enStory,
  title: enTitle,
  settings: enSettings,
  /** The interaction prompt (GDD §11): a glyph for the binding and a verb near the reticle. */
  prompt: {
    verbs: {
      pickUp: 'Pick up',
      use: 'Use',
      open: 'Open',
      close: 'Close',
      read: 'Read',
      examine: 'Examine',
      hide: 'Hide',
      tune: 'Tune',
      ring: 'Ring',
      lift: 'Lift',
      place: 'Place',
      light: 'Light',
      driveNail: 'Drive in the nail',
      pourSalt: 'Pour salt',
      unlock: 'Unlock',
      locked: 'Locked',
      leave: 'Leave',
      play: 'Play',
      rest: 'Rest',
      plug: 'Plug in',
      putOn: 'Put on',
      search: 'Search',
      speak: 'Speak',
      turn: 'Turn',
      climb: 'Climb',
      crank: 'Crank',
      pour: 'Pour',
      pull: 'Pull',
    },
    /** The glyph's label per binding (screen readers; the glyph itself is drawn). */
    glyphs: {
      mouseLeft: 'Left mouse button',
      mouseRight: 'Right mouse button',
      mouseMiddle: 'Middle mouse button',
      pad: 'Gamepad button',
      key: 'Key',
    },
    /** Read out with a hold ring. */
    hold: 'hold',
  },
  deviceLost: {
    title: 'The graphics device was lost',
    body: 'The browser lost its connection to the graphics card, and recovering didn’t work. Your saved progress is safe.',
    reload: 'Reload',
  },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/** The shape every language table must match. */
export type StringTable = Shape<typeof en>;
