/**
 * Render layers (three's `Object3D.layers`), P6.3. Cameras see layer 0 by default; the player's
 * camera and the local (torch, lamp) shadow cameras see every layer. The sun's far cascades see
 * only layer 0, so whatever sits on `vegetation` casts sun shadows into the near cascades alone:
 * shader-instanced vegetation is drawn whole into every cascade it is visible to (no per-instance
 * culling there), and its shadows past LOD0 range would be lost in the far cascades' texels anyway.
 */
export const RENDER_LAYERS = {
  /** Trees and scattered props (their instance buckets). */
  vegetation: 1,
  /**
   * A layer nothing is on. three r186's shadow pass gives a shadow camera that sees layer 0 alone
   * the main camera's layers instead (ShadowNode.updateShadow), so a camera meant to see layer 0
   * only adds this one too.
   */
  none: 31,
} as const;
