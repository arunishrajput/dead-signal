import type { Bindings } from '@engine/input';

/**
 * The game's input actions (ARCHITECTURE §13) and their default bindings (GDD §7). Movement axes
 * are composed from the four move actions plus the left stick; look comes from the mouse and the
 * right stick. Esc is not an action: the browser reserves it for leaving pointer lock, and
 * `app/pause-controls.ts` turns that into pause.
 */
export const ACTIONS = [
  'moveForward',
  'moveBack',
  'moveLeft',
  'moveRight',
  'sprint',
  'crouch',
  'jump',
  'interact',
  'flashlight',
  'focusBeam',
  'radio',
  'tuneUp',
  'tuneDown',
  'antenna',
  'coverEars',
  'inventory',
  'map',
  'journal',
  'watch',
  'leanLeft',
  'leanRight',
] as const;
export type ActionId = (typeof ACTIONS)[number];

/** Most actions take at most this many bindings (keeps the settings file and UI bounded). */
export const MAX_BINDINGS_PER_ACTION = 4;

// No Ctrl bindings: browsers keep Ctrl+W, Ctrl+D and the like even under pointer lock, so a
// crouch on Ctrl would close the tab mid-walk. Crouch takes C, which moves ear-cover to V.
// Q/E are lean (GDD §7.1), so interact is the left mouse button, as in Amnesia.
export const DEFAULT_BINDINGS: Bindings<ActionId> = {
  moveForward: ['key:KeyW', 'key:ArrowUp'],
  moveBack: ['key:KeyS', 'key:ArrowDown'],
  moveLeft: ['key:KeyA', 'key:ArrowLeft'],
  moveRight: ['key:KeyD', 'key:ArrowRight'],
  sprint: ['key:ShiftLeft', 'pad:ls'],
  crouch: ['key:KeyC', 'pad:b'],
  jump: ['key:Space', 'pad:a'],
  interact: ['mouse:0', 'pad:x'],
  // GDD §7.2: tap to toggle; pressing it rapidly shakes a dying torch.
  flashlight: ['key:KeyF', 'pad:y'],
  // GDD §7.2: hold RMB.
  focusBeam: ['mouse:2', 'pad:lt'],
  radio: ['key:KeyX', 'pad:rb'],
  // GDD §7.3: the scroll wheel tunes (Q/E retune while the radio is raised, handled in P15).
  tuneUp: ['wheel:up', 'pad:up'],
  tuneDown: ['wheel:down', 'pad:down'],
  // GDD §7.3: hold R.
  antenna: ['key:KeyR', 'pad:rt'],
  coverEars: ['key:KeyV', 'pad:lb'],
  inventory: ['key:Tab', 'key:KeyI', 'pad:back'],
  map: ['key:KeyM'],
  // P15.1: Vikram's diary (objectives, tales, notes).
  journal: ['key:KeyJ'],
  // GDD §11: raise your wrist with T.
  watch: ['key:KeyT', 'pad:rs'],
  leanLeft: ['key:KeyQ', 'pad:left'],
  leanRight: ['key:KeyE', 'pad:right'],
};
