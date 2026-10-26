/**
 * The local light manager (P6.6, `engine/render/light-manager.ts`): how lamps share the pool of
 * real lights. The pool's size comes from the quality tier (`localLights`, and the local shadow
 * budget less the torch's).
 */
export const LIGHTS_TUNING = {
  /** Lamps beyond this are never lit, m; they dim over the last `fadeM` before it. */
  maxDistanceM: 70,
  fadeM: 15,
  /** A lamp fades into or out of a slot over this long, s. */
  slotFadeS: 0.4,
  /** Lamp shadow maps (streetlights look down a short way). */
  shadowMapSize: 512,
  /** Slots are re-chosen this often. */
  selectHz: 10,
} as const;
