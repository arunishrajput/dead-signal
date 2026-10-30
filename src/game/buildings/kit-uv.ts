/**
 * UVs for the building kit, in metres, from a face's position and normal alone, so neighbouring
 * pieces placed in one plane tile continuously (`batchKit` runs this on placed positions).
 *
 * Each face is mapped in its own frame, Right × Up = N (three is right-handed): Up is world up
 * projected into the face (walls: +y; a roof slope: up the slope, so slate courses and corrugation
 * follow the slope and nothing is foreshortened), or −z on flat faces (as `boxUv`); Right is
 * Up × N, so textures read unmirrored from outside.
 */

/** Below this tilt from flat (|n.y| above it), a face counts as flat. */
const FLAT = 0.9995;

/** Writes the face frame of unit normal `n`: right (0–2) and up (3–5). */
export function faceFrame(nx: number, ny: number, nz: number, out: Float64Array): void {
  if (Math.abs(ny) > FLAT) {
    out[0] = 1;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    out[4] = 0;
    out[5] = ny > 0 ? -1 : 1;
    return;
  }
  const s = Math.sqrt(1 - ny * ny);
  const ux = (-nx * ny) / s;
  const uy = s;
  const uz = (-nz * ny) / s;
  out[0] = uy * nz - uz * ny;
  out[1] = uz * nx - ux * nz;
  out[2] = ux * ny - uy * nx;
  out[3] = ux;
  out[4] = uy;
  out[5] = uz;
}

const _frame = new Float64Array(6);

/**
 * The UV (metres) of point `p` on a face with unit normal `n`, written to `out` at `at`. `turn`
 * rotates it a quarter: (u, v) → (v, −u).
 */
export function kitUv(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  turn: boolean,
  out: Float32Array | number[],
  at: number,
): void {
  faceFrame(nx, ny, nz, _frame);
  const u = px * (_frame[0] ?? 0) + py * (_frame[1] ?? 0) + pz * (_frame[2] ?? 0);
  const v = px * (_frame[3] ?? 0) + py * (_frame[4] ?? 0) + pz * (_frame[5] ?? 0);
  out[at] = turn ? v : u;
  out[at + 1] = turn ? -u : v;
}
