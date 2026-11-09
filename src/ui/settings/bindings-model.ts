import type { ActionId } from '@content/input/bindings';
import { ACTIONS, DEFAULT_BINDINGS, MAX_BINDINGS_PER_ACTION } from '@content/input/bindings';
import { en } from '@content/strings/en';
import type { GamepadLike, InputCode, PAD_BUTTONS, PadButton } from '@engine/input';
import type { Settings } from '@game/stores/settings.store';

/**
 * The rebinding UI's pure parts (P12.6): readable names for input codes, each action's effective
 * list, conflicts, and the store patches that add, remove and reset bindings. The codes' grammar
 * is `engine/input/codes.ts`'s (the UI may import engine types only, so the pad's button order is
 * restated here and type-checked against the engine's).
 */

/** `Gamepad.buttons[i]` is `PAD_ORDER[i]` (the W3C standard mapping). Must equal the engine's. */
export const PAD_ORDER: typeof PAD_BUTTONS = [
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
];

/**
 * Pad buttons that can't be bound: Start opens menus and cancels a capture (the pad's Esc), Home
 * belongs to the system.
 */
export const RESERVED_PAD: ReadonlySet<PadButton> = new Set<PadButton>(['start', 'home']);

/** Same grammar as the engine's `isInputCode` for keys: `KeyboardEvent.code` is alphanumeric. */
const KEY_CODE = /^[A-Za-z][A-Za-z0-9]*$/;

export type Overrides = Settings['bindings'];
export type Effective = Readonly<Record<ActionId, readonly InputCode[]>>;

/**
 * Every action's bindings with the player's overrides applied: the same rule as the engine's
 * `resolveBindings` (an override, even an empty one, replaces the whole default list).
 */
export function effectiveBindings(overrides: Overrides): Effective {
  const out: Record<ActionId, readonly InputCode[]> = { ...DEFAULT_BINDINGS };
  for (const action of ACTIONS) {
    const override = overrides[action];
    if (override) out[action] = override;
  }
  return out;
}

/** Whether the action differs from its default (an override is stored). */
export function isOverridden(overrides: Overrides, action: ActionId): boolean {
  return overrides[action] !== undefined;
}

const s = en.settings.codes;
const KEY_NAMES: Readonly<Record<string, string>> = s.keys;

/** A key's readable name: `KeyW` → W, `Digit1` → 1, `Numpad4` → Num 4, `PageUp` → Page Up. */
function keyLabel(code: string): string {
  const named = KEY_NAMES[code];
  if (named) return named;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) {
    const rest = code.slice('Numpad'.length);
    return s.numpad.replace('{key}', rest.replace(/([a-z])([A-Z])/g, '$1 $2'));
  }
  // F5, PageUp, IntlBackslash: split the words.
  return code.replace(/([a-z])([A-Z0-9])/g, '$1 $2');
}

/** An input code's readable name: "W", "Left mouse", "Pad A", "Wheel up". */
export function codeLabel(code: InputCode): string {
  if (code === 'wheel:up') return s.wheelUp;
  if (code === 'wheel:down') return s.wheelDown;
  const colon = code.indexOf(':');
  const kind = code.slice(0, colon);
  const name = code.slice(colon + 1);
  if (kind === 'mouse') return s.mouse[Number(name)] ?? code;
  if (kind === 'pad') {
    const button = PAD_ORDER.find((b) => b === name);
    return button ? s.pad[button] : code;
  }
  return keyLabel(name);
}

/** Ctrl and ⌘/Win: browsers keep their shortcuts even under pointer lock (Ctrl+W closes the tab). */
export function isRiskyKey(code: InputCode): boolean {
  return /^key:(Control|Meta|OS)(Left|Right)$/.test(code);
}

/**
 * Codes bound to more than one action, with every action using each. The menu warns about them
 * but allows them (a player may want one key for two actions that never happen together).
 */
export function conflicts(effective: Effective): ReadonlyMap<InputCode, readonly ActionId[]> {
  const users = new Map<InputCode, ActionId[]>();
  for (const action of ACTIONS) {
    for (const code of effective[action]) {
      const list = users.get(code);
      if (list) list.push(action);
      else users.set(code, [action]);
    }
  }
  for (const [code, list] of users) if (list.length < 2) users.delete(code);
  return users;
}

/** The other actions `code` is bound to, besides `action`. */
export function otherUsers(
  found: ReadonlyMap<InputCode, readonly ActionId[]>,
  code: InputCode,
  action: ActionId,
): readonly ActionId[] {
  return (found.get(code) ?? []).filter((a) => a !== action);
}

/** Whether another binding fits on the action. */
export function canAdd(list: readonly InputCode[]): boolean {
  return list.length < MAX_BINDINGS_PER_ACTION;
}

const sameList = (a: readonly InputCode[], b: readonly InputCode[]): boolean =>
  a.length === b.length && a.every((code, i) => code === b[i]);

/**
 * The bindings patch that gives `action` exactly `list`: no override when that's its default (so
 * a later improvement to the default still reaches the player), else the list.
 */
export function setPatch(action: ActionId, list: readonly InputCode[]): Overrides {
  return { [action]: sameList(list, DEFAULT_BINDINGS[action]) ? undefined : [...list] };
}

/** The patch adding `code` to `action` (null: already there, or the action is full). */
export function addPatch(
  effective: Effective,
  action: ActionId,
  code: InputCode,
): Overrides | null {
  const list = effective[action];
  if (list.includes(code) || !canAdd(list)) return null;
  return setPatch(action, [...list, code]);
}

/** The patch removing `code` from `action` (an action may end up unbound). */
export function removePatch(effective: Effective, action: ActionId, code: InputCode): Overrides {
  return setPatch(
    action,
    effective[action].filter((c) => c !== code),
  );
}

/** The patch putting one action back on its defaults. */
export function resetPatch(action: ActionId): Overrides {
  return { [action]: undefined };
}

/** The patch putting every action back on its defaults (an empty patch would merge to no change). */
export function resetAllPatch(): Overrides {
  const out: Partial<Record<ActionId, undefined>> = {};
  for (const action of ACTIONS) out[action] = undefined;
  return out;
}

/** A captured key as a code; null for Esc (it cancels a capture and can't be bound) or no code. */
export function keyCode(eventCode: string): InputCode | null {
  if (eventCode === 'Escape' || !KEY_CODE.test(eventCode)) return null;
  return `key:${eventCode}`;
}

/** A captured mouse button (`MouseEvent.button`) as a code; null for buttons past the fifth. */
export function mouseCode(button: number): InputCode | null {
  if (button === 0) return 'mouse:0';
  if (button === 1) return 'mouse:1';
  if (button === 2) return 'mouse:2';
  if (button === 3) return 'mouse:3';
  if (button === 4) return 'mouse:4';
  return null;
}

/** A captured wheel notch as a code (null: no vertical movement). */
export function wheelCode(deltaY: number): InputCode | null {
  if (deltaY < 0) return 'wheel:up';
  if (deltaY > 0) return 'wheel:down';
  return null;
}

/** A captured pad button (standard-mapping index) as a code; null for reserved or unknown ones. */
export function padCode(index: number): InputCode | null {
  const button = PAD_ORDER[index];
  if (!button || RESERVED_PAD.has(button)) return null;
  return `pad:${button}`;
}

/** Trigger travel at which an analog button counts as pressed (the menu's, not the game's). */
const PRESSED_VALUE = 0.5;

export function isPressed(button: { readonly pressed: boolean; readonly value: number }): boolean {
  return button.pressed || button.value > PRESSED_VALUE;
}

/** The pad to read: the first connected one with the standard mapping, else any connected one. */
export function firstPad(pads: readonly (GamepadLike | null)[]): GamepadLike | null {
  let fallback: GamepadLike | null = null;
  for (const pad of pads) {
    if (!pad?.connected) continue;
    if (pad.mapping === 'standard') return pad;
    fallback ??= pad;
  }
  return fallback;
}

/** `navigator.getGamepads()` where it exists (and doesn't throw: some privacy settings block it). */
export function readGamepads(): readonly (GamepadLike | null)[] {
  try {
    return typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  } catch {
    return [];
  }
}
