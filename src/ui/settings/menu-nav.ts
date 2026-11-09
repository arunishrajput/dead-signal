import type { GamepadLike } from '@engine/input';
import { isPressed } from './bindings-model';

/**
 * The menu's navigation actions (P12.6): what arrow keys and a pad's buttons do in a menu. Pure:
 * the pad's held buttons in, edge- and repeat-timed actions out.
 */
export const NAV_ACTIONS = [
  'up',
  'down',
  'left',
  'right',
  'confirm',
  'back',
  'prevSection',
  'nextSection',
] as const;
export type NavAction = (typeof NAV_ACTIONS)[number];

export type Held = Record<NavAction, boolean>;

/** Directions repeat while held (a slider sweeps); buttons fire once a press. */
const REPEATING: ReadonlySet<NavAction> = new Set<NavAction>(['up', 'down', 'left', 'right']);

/** Menu feel: the first repeat after this long held, then one this often (ms). */
export const NAV_REPEAT = { delayMs: 380, everyMs: 110 } as const;

/** Left-stick travel (0–1) that counts as a direction. */
const STICK = 0.55;

/** Standard-mapping indices: A, B, LB, RB, then the d-pad. */
const BUTTON = { a: 0, b: 1, lb: 4, rb: 5, up: 12, down: 13, left: 14, right: 15 } as const;

const record = <T>(value: T): Record<NavAction, T> => ({
  up: value,
  down: value,
  left: value,
  right: value,
  confirm: value,
  back: value,
  prevSection: value,
  nextSection: value,
});

export function createHeld(): Held {
  return record(false);
}

const pressedAt = (pad: GamepadLike, index: number): boolean => {
  const button = pad.buttons[index];
  return button !== undefined && isPressed(button);
};

/** Reads a standard-mapping pad (d-pad or left stick, A, B, LB, RB) into `held`. No allocation. */
export function readPadNav(pad: GamepadLike | null, held: Held): Held {
  const x = pad?.axes[0] ?? 0;
  const y = pad?.axes[1] ?? 0;
  held.up = pad !== null && (pressedAt(pad, BUTTON.up) || y < -STICK);
  held.down = pad !== null && (pressedAt(pad, BUTTON.down) || y > STICK);
  held.left = pad !== null && (pressedAt(pad, BUTTON.left) || x < -STICK);
  held.right = pad !== null && (pressedAt(pad, BUTTON.right) || x > STICK);
  held.confirm = pad !== null && pressedAt(pad, BUTTON.a);
  held.back = pad !== null && pressedAt(pad, BUTTON.b);
  held.prevSection = pad !== null && pressedAt(pad, BUTTON.lb);
  held.nextSection = pad !== null && pressedAt(pad, BUTTON.rb);
  return held;
}

/** Per action: when it went down and when it last fired (NaN: up). */
export type PadNavState = {
  readonly downAt: Record<NavAction, number>;
  readonly firedAt: Record<NavAction, number>;
  /**
   * Buttons already down at the first poll (the A that opened the menu): ignored until released,
   * so a press meant for the screen before never lands on this one.
   */
  readonly stale: Record<NavAction, boolean>;
  primed: boolean;
};

export function createPadNavState(): PadNavState {
  return {
    downAt: record(Number.NaN),
    firedAt: record(Number.NaN),
    stale: record(false),
    primed: false,
  };
}

/**
 * One poll: fires `emit` for each action pressed since the last poll, and for held directions on
 * the repeat schedule (`NAV_REPEAT`).
 */
export function stepPadNav(
  state: PadNavState,
  held: Readonly<Held>,
  nowMs: number,
  emit: (action: NavAction) => void,
): void {
  for (const action of NAV_ACTIONS) {
    if (!held[action]) {
      state.downAt[action] = Number.NaN;
      state.firedAt[action] = Number.NaN;
      state.stale[action] = false;
      continue;
    }
    if (!state.primed) state.stale[action] = true;
    if (state.stale[action]) continue;
    if (Number.isNaN(state.downAt[action])) {
      state.downAt[action] = nowMs;
      state.firedAt[action] = nowMs;
      emit(action);
      continue;
    }
    if (!REPEATING.has(action)) continue;
    const firstRepeat = state.firedAt[action] === state.downAt[action];
    const wait = firstRepeat ? NAV_REPEAT.delayMs : NAV_REPEAT.everyMs;
    if (nowMs - state.firedAt[action] >= wait) {
      state.firedAt[action] = nowMs;
      emit(action);
    }
  }
  state.primed = true;
}
