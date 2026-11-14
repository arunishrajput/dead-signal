/**
 * Where the player stands and faces, for systems outside the player that only read it (terrain
 * streaming now, AI and audio later). Owned by GameRoot, written by the player every frame
 * (`player.pose`, which also runs while paused, so a teleport in a menu moves it).
 */
export type PlayerPose = {
  /** Feet position, m. */
  x: number;
  y: number;
  z: number;
  /** View yaw: 0 faces −z, positive turns left. */
  yawRad: number;
  /** View pitch: positive looks up (P15.2: the story's look-at triggers). */
  pitchRad: number;
  /** Eye height above the feet for the stance (P13: creatures' line of sight). */
  eyeM: number;
  crouched: boolean;
};

export function createPlayerPose(
  feet: readonly [number, number, number] = [0, 0, 0],
  yawDeg = 0,
): PlayerPose {
  return {
    x: feet[0],
    y: feet[1],
    z: feet[2],
    yawRad: (yawDeg * Math.PI) / 180,
    pitchRad: 0,
    eyeM: 1.62,
    crouched: false,
  };
}
