/**
 * Ordered-dither fades (ARCHITECTURE §9.1): an opaque material that dissolves pixel by pixel
 * against a 4×4 Bayer pattern, for LOD cross-fades and distance fades without transparency
 * sorting or blending. Under TAA/grain the pattern reads as a smooth fade.
 */

import { floor, fract, screenCoordinate, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** 2×2 Bayer threshold for integer pixel `a`: [[0, 2], [3, 1]] / 4. */
function bayer2(a: Node<'vec2'>): Node<'float'> {
  const p = floor(a);
  return fract(p.x.mul(0.5).add(p.y.mul(p.y).mul(0.75)));
}

/** 4×4 Bayer threshold in [0, 15/16] for a pixel coordinate (recursive 2×2 construction). */
export function bayer4(pixel: Node<'vec2'>): Node<'float'> {
  return bayer2(pixel.mul(0.5)).mul(0.25).add(bayer2(pixel));
}

/**
 * True where a pixel survives at `opacity` (0 = gone, 1 = solid). Use as `material.maskNode`,
 * which discards where it's false.
 */
export function ditherMask(
  opacity: Node<'float'>,
  pixel: Node<'vec2'> = vec2(screenCoordinate.xy),
): Node<'bool'> {
  return opacity.greaterThan(bayer4(pixel));
}
