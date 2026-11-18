import type { DoorOpening, LampRule } from '@content/schemas/narrative.schema';
import type { GameEventBus } from '@game/events';
import type { StoryContext } from './conditions';
import { evalCondition } from './conditions';

export type WorldRules = {
  /** Re-evaluates the rules; emits `lamp:switch` and `door:unlocked` for what changed. */
  update(): void;
  /** The lamps the rules hold on and off now, and the doors they've opened (debug). */
  readonly state: () => { readonly lamps: Record<string, boolean>; readonly doors: string[] };
};

const ORIGIN = { x: 0, y: 0, z: 0 } as const;

/**
 * The story's hold on the world's things (P17): lamps switched by a condition (`lamp:switch` on
 * each change, the first evaluation included, for the buildings to apply whenever the POI is
 * built) and keyless locked doors opened for good once their condition holds (`door:unlocked`
 * with no item: the world deltas record it, the buildings unlock the leaf). Both follow the flags,
 * so a load puts them back as they were.
 */
export function createWorldRules(
  rules: { readonly lamps: readonly LampRule[]; readonly doors: readonly DoorOpening[] },
  deps: {
    readonly events: GameEventBus;
    readonly context: () => StoryContext;
    /** Doors already unlocked (the world deltas). */
    readonly unlocked: () => readonly string[];
  },
): WorldRules {
  const lamps = new Map<string, boolean>();
  const opened = new Set<string>();
  return {
    update() {
      const ctx = deps.context();
      for (const rule of rules.lamps) {
        const on = evalCondition(rule.on, ctx);
        if (lamps.get(rule.lamp) === on) continue;
        lamps.set(rule.lamp, on);
        deps.events.emit('lamp:switch', { id: rule.lamp, on });
      }
      for (const rule of rules.doors) {
        if (opened.has(rule.door) || !evalCondition(rule.when, ctx)) continue;
        opened.add(rule.door);
        if (deps.unlocked().includes(rule.door)) continue;
        deps.events.emit('door:unlocked', { id: rule.door, pos: ORIGIN, itemId: null });
      }
    },
    state: () => ({ lamps: Object.fromEntries(lamps), doors: [...opened] }),
  };
}
