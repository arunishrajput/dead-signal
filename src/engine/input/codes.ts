/**
 * Device input codes (ARCHITECTURE §13). Strings, so bindings serialize as they are:
 * - `key:<KeyboardEvent.code>`: the physical key, independent of keyboard layout (`key:KeyW`).
 * - `mouse:<button>`: 0 left, 1 middle, 2 right, 3 back, 4 forward.
 * - `wheel:up` / `wheel:down`: one impulse per wheel notch.
 * - `pad:<button>`: the W3C standard gamepad mapping, named Xbox-style.
 */

/** In standard-mapping button order: `PAD_BUTTONS[i]` is `Gamepad.buttons[i]`. */
export const PAD_BUTTONS = [
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'lt',
  'rt',
  'back',
  'start',
  'ls',
  'rs',
  'up',
  'down',
  'left',
  'right',
  'home',
] as const;
export type PadButton = (typeof PAD_BUTTONS)[number];

/** Indexed by `MouseEvent.button`. */
export const MOUSE_CODES = ['mouse:0', 'mouse:1', 'mouse:2', 'mouse:3', 'mouse:4'] as const;
export type MouseCode = (typeof MOUSE_CODES)[number];

export type InputCode =
  | `key:${string}`
  | MouseCode
  | 'wheel:up'
  | 'wheel:down'
  | `pad:${PadButton}`;

// KeyboardEvent.code values are alphanumeric identifiers: KeyW, Digit1, ShiftLeft, F5, Backquote.
const KEY_CODE = /^key:[A-Za-z][A-Za-z0-9]*$/;
const FIXED_CODES: ReadonlySet<string> = new Set<string>([
  ...MOUSE_CODES,
  'wheel:up',
  'wheel:down',
  ...PAD_BUTTONS.map((b) => `pad:${b}`),
]);

/** True for a well-formed code (validates bindings read from saved settings). */
export function isInputCode(value: unknown): value is InputCode {
  return typeof value === 'string' && (FIXED_CODES.has(value) || KEY_CODE.test(value));
}
