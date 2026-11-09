import { INPUT_TUNING } from '@content/tuning/input';
import type { GamepadLike } from '@engine/input/gamepad';

/**
 * A gamepad as menu navigation outside the game (P12.5): the title and the pause menu have no
 * input system (the game's is in the game chunk, and paused), so menus read the pad themselves.
 * Pure: which buttons and stick directions are held, and when a held one repeats.
 */

export type MenuNav = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

/** Bit `i` of a held mask is `MENU_NAVS[i]`. */
export const MENU_NAVS: readonly MenuNav[] = ['up', 'down', 'left', 'right', 'confirm', 'back'];

const UP = 1;
const DOWN = 2;
const LEFT = 4;
const RIGHT = 8;
const CONFIRM = 16;
const BACK = 32;
/** Directions repeat while held; A and B act once per press. */
const REPEATS = UP | DOWN | LEFT | RIGHT;

/** The W3C standard mapping: A, B, then the d-pad. */
const BUTTONS: readonly (readonly [index: number, bit: number])[] = [
  [0, CONFIRM],
  [1, BACK],
  [12, UP],
  [13, DOWN],
  [14, LEFT],
  [15, RIGHT],
];

export type MenuPadTuning = {
  /** The stick's radial deadzone (the game's). */
  readonly deadzone: number;
  /** Past this deflection (0–1, after the deadzone) the stick reads as a direction. */
  readonly stickThreshold: number;
  /** A held direction repeats after `repeatDelayMs`, then every `repeatIntervalMs`. */
  readonly repeatDelayMs: number;
  readonly repeatIntervalMs: number;
};

export const MENU_PAD_TUNING: MenuPadTuning = {
  deadzone: INPUT_TUNING.stickDeadzone,
  stickThreshold: 0.5,
  // A keyboard's typematic feel: a deliberate first step, then a brisk run along the dial.
  repeatDelayMs: 380,
  repeatIntervalMs: 120,
};

/**
 * The pad to read: the first connected one with the standard mapping, else any connected one
 * (as `engine/input/gamepad.ts`'s `pickGamepad`; `ui` imports `engine` as types only).
 */
export function pickPad(
  pads: ArrayLike<GamepadLike | null> | null | undefined,
): GamepadLike | null {
  if (!pads) return null;
  let fallback: GamepadLike | null = null;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad?.connected) continue;
    if (pad.mapping === 'standard') return pad;
    fallback ??= pad;
  }
  return fallback;
}

/**
 * What the pad holds now, as a mask of `MENU_NAVS` bits: A, B, the d-pad, and the left stick
 * pushed past the threshold along its stronger axis (so a diagonal moves one way, not two).
 */
export function heldMask(pad: GamepadLike | null, tuning: MenuPadTuning = MENU_PAD_TUNING): number {
  if (!pad) return 0;
  let mask = 0;
  for (const [index, bit] of BUTTONS) if (pad.buttons[index]?.pressed) mask |= bit;
  const x = pad.axes[0] ?? 0;
  const y = pad.axes[1] ?? 0;
  const magnitude = Math.hypot(x, y);
  if (magnitude > tuning.deadzone) {
    // Radial deadzone, rescaled so the deflection rises from 0 at its edge to 1 at full tilt.
    const deflection = (Math.min(magnitude, 1) - tuning.deadzone) / (1 - tuning.deadzone);
    if (deflection >= tuning.stickThreshold) {
      if (Math.abs(x) > Math.abs(y)) mask |= x > 0 ? RIGHT : LEFT;
      else mask |= y > 0 ? DOWN : UP;
    }
  }
  return mask;
}

export type PadRepeat = {
  /** Feeds the held mask at `nowMs`; calls `emit` for each new press and each repeat due. */
  update(mask: number, nowMs: number, emit: (nav: MenuNav) => void): void;
  /** Forgets everything: the next update primes again. */
  reset(): void;
};

/**
 * Edges and repeats from held masks. Whatever is held at the first update is ignored until it is
 * released: the press that opened this menu (A on the title's Settings) must not act again in it.
 */
export function createPadRepeat(tuning: MenuPadTuning = MENU_PAD_TUNING): PadRepeat {
  let primed = false;
  let prev = 0;
  let ignored = 0;
  const nextAt = new Float64Array(MENU_NAVS.length);
  return {
    update(mask, nowMs, emit) {
      if (!primed) {
        primed = true;
        prev = mask;
        ignored = mask;
        return;
      }
      ignored &= mask;
      for (let i = 0; i < MENU_NAVS.length; i++) {
        const bit = 1 << i;
        if (!(mask & bit) || ignored & bit) continue;
        const nav = MENU_NAVS[i] as MenuNav;
        if (!(prev & bit)) {
          emit(nav);
          nextAt[i] = nowMs + tuning.repeatDelayMs;
        } else if (REPEATS & bit && nowMs >= (nextAt[i] ?? 0)) {
          emit(nav);
          nextAt[i] = nowMs + tuning.repeatIntervalMs;
        }
      }
      prev = mask;
    },
    reset() {
      primed = false;
      prev = 0;
      ignored = 0;
    },
  };
}
