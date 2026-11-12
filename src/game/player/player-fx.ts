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
};

export function createPlayerFx(): PlayerFx {
  return { swayRad: 0, panicS: 0, lookScale: 1, jerkYawRad: 0, jerkS: 0.2 };
}
