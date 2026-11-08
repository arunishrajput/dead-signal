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
      'Dead Signal is a psychological horror game. It deals with death, disease, the endangerment of children and themes close to suicide.',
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
  },
  pause: {
    title: 'Paused',
    resume: 'Resume',
    hint: 'Esc or click Resume to return.',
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
    },
    /** Subtitle texts by cue key. P9.7's test lines; the story's arrive in P15. */
    lines: {
      'test-hurry-up': 'Hurry up.',
      'test-backup': 'Call for backup.',
    },
  },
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
