import type { SurfaceId } from '@content/world/surfaces';
import type { EventBus } from '@engine/core/events';
import { createEventBus } from '@engine/core/events';

/** A world position in an event payload (a fresh plain object per event; events are rare). */
export type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

/**
 * Every game event (ARCHITECTURE §8). Naming: `domain:verb-past`. Each phase adds the events it
 * introduces here and documents them in §8.
 */
export type GameEvents = {
  /** Something audible happened: AI hearing (P13) checks `radius` against distance (GDD §7.4). */
  'noise:emitted': {
    readonly pos: Vec3;
    readonly radius: number;
    readonly source: 'player' | 'object' | 'radio' | 'creature';
  };
  /**
   * A footfall (P2.6): once per stride while grounded, when `sim.stepPhase` crosses a whole
   * number (also the head-bob's lowest point). Feet alternate. Audio picks the sound (P9).
   */
  'player:footstep': {
    readonly pos: Vec3;
    readonly surface: SurfaceId;
    readonly speedMps: number;
    readonly foot: 'left' | 'right';
  };
  /** The torch was switched on or off (P2.7). */
  'flashlight:toggled': { readonly on: boolean };
  /** A low torch was shaken back to full beam for a few seconds (P2.7, GDD §7.2). */
  'flashlight:shaken': { readonly boostS: number };
  /** The player left the ground in a jump (fired from the fixed step). */
  'player:jumped': { readonly pos: Vec3 };
  /**
   * The player left the playable area or fell through the ground (P4.8): the player teleports to
   * `recoverTo`, the last safe spot the bounds system recorded.
   */
  'player:out-of-bounds': {
    readonly pos: Vec3;
    readonly recoverTo: Vec3;
    readonly reason: 'outside' | 'below-ground';
  };
  /** The player touched down after being airborne. */
  'player:landed': {
    readonly pos: Vec3;
    /** Fall speed at impact, m/s (positive). */
    readonly fallSpeedMps: number;
    readonly surface: SurfaceId;
  };
};

export type GameEventBus = EventBus<GameEvents>;

/** One bus per running game, created by GameRoot and passed to the systems that need it. */
export function createGameEvents(): GameEventBus {
  return createEventBus<GameEvents>();
}
