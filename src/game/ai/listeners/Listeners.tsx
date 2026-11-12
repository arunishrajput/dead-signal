import type { QualityStore } from '@engine/render/quality';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import type { Wards } from '@game/protections/wards';

/** What the story (P15.5's Midnight Broadcast) and debug ask of the Listeners. */
export type ListenersApi = {
  /** Wakes them for the broadcast (they move while unobserved) or stills them. */
  setActive(on: boolean): void;
  readonly active: boolean;
};

export type ListenersProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;
  /** Diyas' circles hold them 6 m off (`wards.inside(x, z, 'listener')`). */
  readonly wards: Wards;
  readonly quality: QualityStore;
  /** The wet-cloth sheen follows `weather.uniforms.wetness`. */
  readonly weather: Weather;
  /** Moves the player (the grab's shunt, 30 m back into darkness): feet and facing. */
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;
  /** Where the API is published for the story and debug. */
  readonly port: { current: ListenersApi | null };
  readonly debug: boolean;
};

/**
 * The Listeners (GDD §8.4; P14.6): nearly 1,900 shades as instanced silhouettes and impostors,
 * inert except during the Midnight Broadcast, when they close in while unobserved. Mounted inside
 * the open world's level (`LevelEnv`, Rapier). P14.2b's stub: P14.6 fills it.
 */
export function Listeners(_props: ListenersProps): null {
  return null;
}
