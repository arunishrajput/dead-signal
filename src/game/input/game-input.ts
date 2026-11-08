import type { ActionId } from '@content/input/bindings';
import { ACTIONS, DEFAULT_BINDINGS } from '@content/input/bindings';
import { INPUT_TUNING } from '@content/tuning/input';
import type { Bindings, Input, InputCode, LookSettings } from '@engine/input';
import { createInput, resolveBindings } from '@engine/input';
import type { Settings } from '@game/stores/settings.store';

export type GameInput = Input<ActionId>;

export function bindingsFrom(settings: Settings): Bindings<ActionId> {
  return resolveBindings(ACTIONS, DEFAULT_BINDINGS, settings.bindings);
}

/** One action's bindings with the player's overrides (the UI's prompt glyphs). */
export function actionBindings(
  overrides: Settings['bindings'],
  action: ActionId,
): readonly InputCode[] {
  return resolveBindings(ACTIONS, DEFAULT_BINDINGS, overrides)[action];
}

export function lookFrom(settings: Settings): LookSettings {
  return {
    sensitivity: settings.mouseSensitivity,
    invertY: settings.invertY,
    smoothing: settings.accessibility.mouseSmoothing,
  };
}

/** The game's input layer, configured from the current settings. Pure: attach it in an effect. */
export function createGameInput(settings: Settings): GameInput {
  return createInput({
    actions: ACTIONS,
    bindings: bindingsFrom(settings),
    tuning: INPUT_TUNING,
    look: lookFrom(settings),
  });
}

export function isActionId(value: unknown): value is ActionId {
  return typeof value === 'string' && (ACTIONS as readonly string[]).includes(value);
}

export type InputDebugApi = {
  readonly actions: readonly ActionId[];
  press(action: string): void;
  hold(action: string): void;
  release(action: string): void;
  releaseAll(): void;
  look(xRad: number, yRad: number): void;
};

/**
 * `__DS__.input` (ARCHITECTURE §13, §19): E2E drives the action layer through it. An unknown
 * action throws, so a typo in a test fails loudly instead of doing nothing.
 */
export function createInputDebugApi(input: GameInput): InputDebugApi {
  const check = (action: string): ActionId => {
    if (!isActionId(action)) throw new Error(`[input] unknown action: ${action}`);
    return action;
  };
  return {
    actions: ACTIONS,
    press: (action) => input.inject.press(check(action)),
    hold: (action) => input.inject.hold(check(action)),
    release: (action) => input.inject.release(check(action)),
    releaseAll: () => input.inject.releaseAll(),
    look: (xRad, yRad) => input.inject.look(xRad, yRad),
  };
}
