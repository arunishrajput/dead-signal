import type { DeathPose } from './death-sequence';
import { createDeathPose } from './death-sequence';

/**
 * What the body's state does to the player's view (P14.1, GDD §7.8): written by the fear system,
 * read by the camera rig (sway) and the intent system (panic). Hot data, GameRoot's, mutated in
 * place; all zero when calm.
 */
export type PlayerFx = {
  /** Camera sway amplitude, radians (0: none; the rig skips it under Reduce Motion). */
  swayRad: number;
  /** Seconds of panic left: look input is coarse (`lookScale`). */
  panicS: number;
  /** Look input is scaled by this while panicking. */
  lookScale: number;
  /** Yaw still to turn toward a sound (the panic's jerk), radians; the intent system drains it. */
  jerkYawRad: number;
  /** The jerk turns `jerkYawRad` over about this long, s. */
  jerkS: number;
  /** Pitch still to turn (a story sequence's look, P15.3), radians; drained like the jerk. */
  nudgePitchRad: number;
  /** A story sequence's slowdown (P15.3): movement speed and look input × this. */
  storySlow: number;
  /** A wound's limp (P14.2b, GDD §7.7): top speeds × this. */
  speedScale: number;
  /** A wound's slower stamina regeneration: × this. */
  regenScale: number;
  /** How much a wound shows on screen, 0–1 (the fear look's edges). */
  wound01: number;
  /** The dark of a hiding place, 0–1 (P14.7: the screen closes in by this). */
  shade01: number;
  /** A death sequence is playing (P14.8): the camera shows `deathPose`, the player is held. */
  deathActive: boolean;
  readonly deathPose: DeathPose;
  /** The death sequence's dark, 0–1 (the screen closes in by this). */
  deathShade01: number;
  /** Vikram at nine (P17.3, the memory of 1986): a child's height and pace, no sprint, no jump. */
  child: boolean;
  /**
   * On a ladder (P17.4: the mast's): forward climbs, back goes down, along `place`'s path from
   * 0 to `topM` m; off at the foot. Null: on his feet.
   */
  climb: Climb | null;
};

export type Climb = {
  /** How far up, m. */
  h: number;
  readonly topM: number;
  readonly mps: number;
  /** The feet's world point at height `h` up the ladder. */
  readonly place: (h: number, out: { x: number; y: number; z: number }) => void;
  /** At the top already (its event is sent once). */
  top: boolean;
};

export function createPlayerFx(): PlayerFx {
  return {
    swayRad: 0,
    panicS: 0,
    lookScale: 1,
    jerkYawRad: 0,
    jerkS: 0.2,
    nudgePitchRad: 0,
    storySlow: 1,
    speedScale: 1,
    regenScale: 1,
    wound01: 0,
    shade01: 0,
    deathActive: false,
    deathPose: createDeathPose(),
    deathShade01: 0,
    child: false,
    climb: null,
  };
}
