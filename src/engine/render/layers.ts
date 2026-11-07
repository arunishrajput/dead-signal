/**
 * Render layers (three's `Object3D.layers`), P6.3, P10.8. Cameras see layer 0 by default; the
 * player's camera and the torch's shadow camera see every layer. Everything big (terrain, a POI's
 * shell) stays on layer 0 and casts into all the sun's cascades; what doesn't earn its draw in
 * every cascade sits on its own layer, and each kind of shadow camera names what it sees:
 *
 * | layer        | sun's cascades                      | lamps' shadows | torch's |
 * |---|---|---|---|
 * | `vegetation` | near (`vegetationCascades`)         | Ultra only     | yes     |
 * | `detail`     | near (`vegetationCascades`)         | yes            | yes     |
 * | `plug`       | near, always at least the nearest   | yes            | yes     |
 * | `interior`   | never                               | yes            | yes     |
 *
 * Every cascade redraws every caster in it, so a POI's hall was 76 draws on Medium and 140 on High
 * (P10.8); the sun can't see far into a room anyway, and its shadows of small things past the near
 * cascades would be lost in the far cascades' texels.
 */
export const RENDER_LAYERS = {
  /**
   * Trees and scattered props (their instance buckets): shader-instanced, so drawn whole into
   * every cascade they are visible to (no per-instance culling there).
   */
  vegetation: 1,
  /** A POI's interior: partitions, interior props and decals, partition doors' leaves. */
  interior: 2,
  /** A POI's merged exterior props: small casters, none on Low (no vegetation shadows there). */
  detail: 3,
  /** Outside doors' leaves: they plug holes in the walls, so the nearest cascade always sees them. */
  plug: 4,
  /**
   * A layer nothing is on. three r186's shadow pass gives a shadow camera that sees layer 0 alone
   * the main camera's layers instead (ShadowNode.updateShadow), so a camera meant to see layer 0
   * only adds this one too.
   */
  none: 31,
} as const;

const bit = (layer: number): number => 1 << layer;

/** The mask (`Layers.mask`) of what the sun's cascade `index` sees (0 is the nearest). */
export function cascadeLayers(index: number, vegetationCascades: number): number {
  let mask = bit(0) | bit(RENDER_LAYERS.none);
  if (index < vegetationCascades) {
    mask |= bit(RENDER_LAYERS.vegetation) | bit(RENDER_LAYERS.detail);
  }
  if (index === 0 || index < vegetationCascades) mask |= bit(RENDER_LAYERS.plug);
  return mask;
}

/** The mask of what a lamp's shadow camera sees: all but, unless asked, the vegetation. */
export function lampShadowLayers(vegetation: boolean): number {
  let mask =
    bit(0) | bit(RENDER_LAYERS.interior) | bit(RENDER_LAYERS.detail) | bit(RENDER_LAYERS.plug);
  if (vegetation) mask |= bit(RENDER_LAYERS.vegetation);
  return mask;
}
