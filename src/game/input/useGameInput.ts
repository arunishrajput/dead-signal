import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { createInputSystem } from '@engine/input';
import type { SettingsStore } from '@game/stores/settings.store';
import { useEffect, useState } from 'react';
import type { GameInput } from './game-input';
import { bindingsFrom, createGameInput, createInputDebugApi, lookFrom } from './game-input';

/**
 * The running game's input: listens to the window, polls in the scheduler's `input` phase, and
 * follows rebinding and look changes in the settings live. Also exposes `__DS__.input` and
 * `__DS__.state().input`.
 */
export function useGameInput(scheduler: Scheduler, settings: SettingsStore): GameInput {
  const [input] = useState(() => createGameInput(settings.getState()));

  useEffect(() => {
    const apply = (): void => {
      const current = settings.getState();
      input.setBindings(bindingsFrom(current));
      input.setLook(lookFrom(current));
    };
    // Settings may have changed between the first render and this effect.
    apply();
    const removers = [
      settings.subscribe(apply),
      input.attach(window),
      scheduler.register(createInputSystem(input)),
      exposeDebug('input', createInputDebugApi(input)),
      exposeDebugState('input', () => ({
        held: input.heldActions(),
        look: { x: input.look.x, y: input.look.y },
      })),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [input, scheduler, settings]);

  return input;
}
