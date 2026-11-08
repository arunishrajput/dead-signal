/**
 * The pure parts of the jhola's item pictures (P11.4, GDD §11: "items as small 3D renders"):
 * where the camera stands for an item, how far back to frame it, and turning pixels read back
 * from a render target into an image's rows. `ItemIcons.tsx` does the drawing.
 */

/** A 3-vector (the scratch objects and three's vectors both fit). */
export type Vec3Like = { x: number; y: number; z: number };

/**
 * How an icon is drawn. Its own table rather than the examine view's: a fixed 3/4 view from
 * above, a narrow lens (little perspective at this size), the item filling the square.
 */
export const ICON = {
  /** Square, px: 256 × 4 bytes is a whole WebGPU readback row (aligned to 256 bytes). */
  sizePx: 256,
  fovDeg: 22,
  /** How much of the half-view the item's farthest corner reaches (a margin for the shadow). */
  fill: 0.84,
  /** The camera's turn about y from the item's front (+z), toward its right (+x). */
  yawDeg: 32,
  /**
   * Its height above the horizon: low for tall things (the oil bottle shows its side), high for
   * flat ones (the payal, the key read from above); between by the item's proportions.
   */
  pitchDeg: { tall: 20, flat: 58 },
  /** The game's look: AgX after this exposure, then sRGB (the post pipeline's output). */
  exposure: 1.15,
  /**
   * What metal reflects (the torch, the key, the payal; sRGB colours, as three's): a dark floor,
   * a warm wall, and a soft box toward the key light (its lobe's exponent on a mirror; strength).
   */
  studio: {
    floor: '#0d0a07',
    wall: '#6e5c49',
    box: '#fff1de',
    boxSharpness: 40,
    boxStrength: 2.4,
  },
  /** A warm key from the upper left, a cool fill from the right, a warm rim from behind. */
  light: {
    key: { color: '#ffd9a8', intensity: 2.8, position: [-1, 1.6, 1.4] },
    fill: { color: '#a9b8d6', intensity: 0.8, position: [1.5, 0.4, 0.7] },
    rim: { color: '#ffe6c4', intensity: 1.6, position: [0.4, 0.9, -1.5] },
    ambient: 0.22,
  },
} as const;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * The camera's pitch for an item of this size (metres): `pitchDeg.tall` when it's at least as
 * tall as it is long, rising to `pitchDeg.flat` as it flattens.
 */
export function iconPitchRad(
  size: Vec3Like,
  pitchDeg: { readonly tall: number; readonly flat: number } = ICON.pitchDeg,
): number {
  const across = Math.max(size.x, size.z, 1e-6);
  const flatness = clamp01(1 - size.y / across);
  return ((pitchDeg.tall + (pitchDeg.flat - pitchDeg.tall) * flatness) * Math.PI) / 180;
}

/**
 * The unit direction from the item toward the camera: yaw about +y from +z (toward +x), pitch
 * above the horizon.
 */
export function viewDirection(yawRad: number, pitchRad: number, out: Vec3Like): Vec3Like {
  const c = Math.cos(pitchRad);
  out.x = Math.sin(yawRad) * c;
  out.y = Math.sin(pitchRad);
  out.z = Math.cos(yawRad) * c;
  return out;
}

const _r = { x: 0, y: 0, z: 0 };
const _u = { x: 0, y: 0, z: 0 };

/**
 * How far back a camera looking at the box's middle along `-dir` (`dir` unit, toward the camera,
 * not straight up or down) must stand so every corner of the box sits within `fill` of a square
 * view's half-size (vertical field of view `fovRad`). Perspective: a corner nearer the camera
 * needs more room. Metres from the box's middle.
 */
export function frameDistance(
  min: Vec3Like,
  max: Vec3Like,
  dir: Vec3Like,
  fovRad: number,
  fill: number,
): number {
  // The camera looks along −dir: its right is (−dir × +y) normalised, its up is dir × right.
  const rl = Math.hypot(dir.z, dir.x);
  if (rl < 1e-9) throw new Error('frameDistance: the view must not be straight down');
  _r.x = dir.z / rl;
  _r.y = 0;
  _r.z = -dir.x / rl;
  _u.x = dir.y * _r.z - dir.z * _r.y;
  _u.y = dir.z * _r.x - dir.x * _r.z;
  _u.z = dir.x * _r.y - dir.y * _r.x;
  const cx = (min.x + max.x) / 2;
  const cy = (min.y + max.y) / 2;
  const cz = (min.z + max.z) / 2;
  const reach = Math.tan(fovRad / 2) * fill;
  let distance = 0;
  for (let i = 0; i < 8; i++) {
    const dx = (i & 1 ? max.x : min.x) - cx;
    const dy = (i & 2 ? max.y : min.y) - cy;
    const dz = (i & 4 ? max.z : min.z) - cz;
    const x = Math.abs(dx * _r.x + dy * _r.y + dz * _r.z);
    const y = Math.abs(dx * _u.x + dy * _u.y + dz * _u.z);
    // Toward the camera: this corner is that much nearer.
    const z = dx * dir.x + dy * dir.y + dz * dir.z;
    distance = Math.max(distance, Math.max(x, y) / reach + z);
  }
  return distance;
}

/**
 * Pixels read back from a render target as an image's rows, top row first (`ImageData`): drops
 * each row's padding (WebGPU pads rows to 256 bytes; the stride is inferred from the length) and
 * flips them when the backend's rows start at the bottom (WebGL). RGBA, 4 bytes a pixel.
 */
export function toImageRows(
  data: ArrayLike<number>,
  width: number,
  height: number,
  bottomUp: boolean,
  out: Uint8ClampedArray = new Uint8ClampedArray(width * height * 4),
): Uint8ClampedArray {
  const row = width * 4;
  const stride = height > 1 ? (data.length - row) / (height - 1) : row;
  if (!Number.isInteger(stride) || stride < row) {
    throw new Error(`toImageRows: ${data.length} bytes don't make ${height} rows of ${width} px`);
  }
  if (out.length < row * height) throw new Error('toImageRows: the output is too small');
  for (let y = 0; y < height; y++) {
    const from = (bottomUp ? height - 1 - y : y) * stride;
    const to = y * row;
    for (let i = 0; i < row; i++) out[to + i] = data[from + i] ?? 0;
  }
  return out;
}
