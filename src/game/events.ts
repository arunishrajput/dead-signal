import type { EventBus } from '@engine/core/events';
import { createEventBus } from '@engine/core/events';

/**
 * Every game event (ARCHITECTURE §8). Naming: `domain:verb-past`. Each phase adds the events it
 * introduces here and documents them in §8 (the first ones arrive with the player in P2).
 */
export type GameEvents = Record<never, never>;

export type GameEventBus = EventBus<GameEvents>;

/** One bus per running game, created by GameRoot and passed to the systems that need it. */
export function createGameEvents(): GameEventBus {
  return createEventBus<GameEvents>();
}
