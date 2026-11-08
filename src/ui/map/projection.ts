/** A world rectangle on the ground plane, metres. */
export type WorldBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};

/** The sheet's drawing space (SVG user units, y down) and the paper kept clear round its edge. */
export type SheetFrame = {
  readonly width: number;
  readonly height: number;
  readonly marginU: number;
};

export type SheetProjection = {
  readonly width: number;
  readonly height: number;
  /** Sheet units per metre. */
  readonly scale: number;
  /** World (x, z) → sheet (x, y). */
  toSheet(x: number, z: number): [number, number];
  /** Sheet (x, y) → world (x, z). */
  toWorld(sx: number, sy: number): [number, number];
};

/** The bounds of a set of world points, grown by `marginM` on every side. */
export function boundsOf(
  points: Iterable<readonly [number, number]>,
  marginM: number,
): WorldBounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (minX > maxX) return { minX: -marginM, maxX: marginM, minZ: -marginM, maxZ: marginM };
  return { minX: minX - marginM, maxX: maxX + marginM, minZ: minZ - marginM, maxZ: maxZ + marginM };
}

/**
 * Bhola's sheet over the valley (P11.8): `bounds` fitted inside the frame's margin at one scale,
 * centred, north (+z) up. **East (+x) is on the left:** three is right-handed, so the world seen
 * from above with north up is the GDD map mirrored (ARCHITECTURE §10's axes: facing north, east is
 * on your left). Bhola drew the valley he walks, so his sheet matches what the player sees.
 */
export function sheetProjection(bounds: WorldBounds, frame: SheetFrame): SheetProjection {
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
  const scale = Math.min(
    (frame.width - 2 * frame.marginU) / spanX,
    (frame.height - 2 * frame.marginU) / spanZ,
  );
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const hw = frame.width / 2;
  const hh = frame.height / 2;
  return {
    width: frame.width,
    height: frame.height,
    scale,
    toSheet: (x, z) => [hw - (x - cx) * scale, hh - (z - cz) * scale],
    toWorld: (sx, sy) => [cx - (sx - hw) / scale, cz - (sy - hh) / scale],
  };
}

/**
 * The rotation (degrees, clockwise as SVG turns) that points a mark drawn pointing up the sheet
 * where the player faces. The player's yaw: 0 faces −z (south, down the sheet), positive turns
 * left; on the mirrored sheet a left turn from facing down swings the mark toward the sheet's
 * right, so it's 180° − yaw, kept in [0, 360).
 */
export function facingOnSheetDeg(yawDeg: number): number {
  return (((180 - yawDeg) % 360) + 360) % 360;
}
