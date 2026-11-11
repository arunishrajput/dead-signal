import type { NavQuery } from '@engine/nav/nav-query';
import type { LightManager } from '@engine/render/light-manager';
import type { Shelters } from '@engine/render/shelters';
import type { Wind } from '@engine/render/wind';
import type { NavDemand } from '@game/ai/nav/level-nav';
import type { AmbientVolumes } from '@game/atmosphere/ambient-volumes';
import type { DoorRegistry } from '@game/world/door-system';
import type { OpenWorld } from '@game/world/world-level';
import { createContext, useContext } from 'react';

/**
 * What a level shares with the systems rendered inside it (P9.3): the player, audio, later
 * creatures. Provided by `LevelScene` around its `<Physics>` children.
 */
export type LevelEnv = {
  /** The streamed open world (layout, terrain); null in test levels. */
  readonly world: OpenWorld | null;
  /** The open world's wind (ticked by `WorldWind`); null in test levels, which have none. */
  readonly wind: Wind | null;
  /** Roofed spaces (no rain; muffled rain sound). */
  readonly shelters: Shelters;
  /** Interiors' ambient overrides. */
  readonly ambientVolumes: AmbientVolumes;
  /** The local light pool (streetlights, lamps; P11.9's diyas). */
  readonly lights: LightManager;
  /**
   * The navmesh's queries (P13.1): tiles stream round the player in every level; with no tiles
   * near a point, queries there answer null or false.
   */
  readonly nav: NavQuery;
  /** Who wants the navmesh streamed (P13.9: tiles cost only while wanted). */
  readonly navDemand: NavDemand;
  /** The open world's doors (P13.7: creatures open them at their links); null in test levels. */
  readonly doors: DoorRegistry | null;
};

export const LevelEnvContext = createContext<LevelEnv | null>(null);

/** The level's environment; throws outside `LevelScene`. */
export function useLevelEnv(): LevelEnv {
  const env = useContext(LevelEnvContext);
  if (!env) throw new Error('useLevelEnv outside LevelScene');
  return env;
}
