import { abs, float, fract, fwidth, max, min, normalWorld, positionWorld } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * Antialiased grid lines in one plane: 1 on a line about `widthPx` pixels wide, 0 between. The
 * distance to the nearest line is measured in pixels through screen-space derivatives (`fwidth`),
 * so lines keep their width at any distance; where cells shrink below ~2 pixels the lines fade out
 * instead of turning into moiré.
 */
function planeLines(coord: Node<'vec2'>, widthPx: number): Node<'float'> {
  const perPixel = fwidth(coord);
  const distancePx = abs(fract(coord.sub(0.5)).sub(0.5)).div(perPixel);
  const line = float(1).sub(min(min(distancePx.x, distancePx.y).div(widthPx), 1));
  const fade = float(1).sub(max(perPixel.x, perPixel.y).mul(2)).clamp(0, 1);
  return line.mul(fade);
}

/**
 * World-space grid lines on any surface, every `cellM` meters: the grids of the three axis planes
 * blended by the world normal (triplanar), so walls, floors and slopes all get them.
 */
export function worldGridNode(cellM: number, widthPx: number): Node<'float'> {
  const p = positionWorld.div(cellM);
  const w = abs(normalWorld);
  return planeLines(p.zy, widthPx)
    .mul(w.x)
    .add(planeLines(p.xz, widthPx).mul(w.y))
    .add(planeLines(p.xy, widthPx).mul(w.z));
}
