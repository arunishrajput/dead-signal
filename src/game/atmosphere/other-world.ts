import { OTHER_TUNING } from '@content/tuning/other';
import type { AtmosphereState } from './atmosphere';

/**
 * The Other Kalaghat (P15.5): how far the town has turned, 0 … 1, easing linearly toward
 * `target` (the broadcast sets it). Hot data, GameRoot's: the atmosphere, the rain and the screen
 * read `value` each frame.
 */
export type OtherWorld = { value: number; target: number };

export function createOtherWorld(): OtherWorld {
  return { value: 0, target: 0 };
}

/** Moves `value` toward `target`: in over `inS`, out over `outS`. */
export function stepOther(o: OtherWorld, dtS: number, t = OTHER_TUNING): void {
  if (o.value < o.target) o.value = Math.min(o.target, o.value + dtS / t.inS);
  else if (o.value > o.target) o.value = Math.max(o.target, o.value - dtS / t.outS);
}

type V3 = { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown };
const lerp3 = (v: V3, c: readonly number[], k: number): void => {
  v.set(
    v.x + ((c[0] ?? 0) - v.x) * k,
    v.y + ((c[1] ?? 0) - v.y) * k,
    v.z + ((c[2] ?? 0) - v.z) * k,
  );
};

/**
 * Turns this frame's atmosphere toward the Other Kalaghat by `k` (pure but for `state`): the sky
 * to a bruised red without stars, the fog rust-dark, the key light cold and weak, the fill red
 * above and nearly none below. No allocation.
 */
export function blendOther(state: AtmosphereState, k: number, t = OTHER_TUNING): void {
  if (k <= 0) return;
  lerp3(state.zenith, t.sky.zenith, k);
  lerp3(state.horizon, t.sky.horizon, k);
  lerp3(state.glow, t.sky.glow, k);
  state.stars *= 1 - k;
  lerp3(state.fog, t.fog.color, k);
  const s = 1 + (t.key.scale - 1) * k;
  state.keyLight.set(
    state.keyLight.x * s * (1 + (t.key.tint[0] - 1) * k),
    state.keyLight.y * s * (1 + (t.key.tint[1] - 1) * k),
    state.keyLight.z * s * (1 + (t.key.tint[2] - 1) * k),
  );
  lerp3(state.hemiSky, t.hemi.sky, k);
  lerp3(state.hemiGround, t.hemi.ground, k);
}
