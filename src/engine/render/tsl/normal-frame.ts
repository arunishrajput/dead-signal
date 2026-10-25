/**
 * Normal mapping without precomputed tangents around a normal the caller supplies (Schüler 2013,
 * "Normal Mapping Without Precomputed Tangents"; three's `TangentUtils` does the same around the
 * mesh's own `normalView`). For meshes whose vertices a shader moves and turns (instancing done in
 * `positionNode`), where `normalView` would still be the geometry's unturned normal.
 */
import { dFdx, dFdy, positionView } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * The view-space normal: `normal` (view space, unit) perturbed by `mapped`, a tangent-space
 * normal in [−1, 1], with the tangent frame from screen-space derivatives of the view position
 * and `uvNode`.
 */
export function perturbNormal(
  normal: Node<'vec3'>,
  mapped: Node<'vec3'>,
  uvNode: Node<'vec2'>,
): Node<'vec3'> {
  const q0 = dFdx(positionView);
  const q1 = dFdy(positionView);
  const st0 = dFdx(uvNode);
  const st1 = dFdy(uvNode);
  const q1perp = q1.cross(normal);
  const q0perp = normal.cross(q0);
  const t = q1perp.mul(st0.x).add(q0perp.mul(st1.x));
  const b = q1perp.mul(st0.y).add(q0perp.mul(st1.y));
  const det = t.dot(t).max(b.dot(b));
  const scale = det.equal(0).select(0, det.inverseSqrt());
  return t
    .mul(scale)
    .mul(mapped.x)
    .add(b.mul(scale).mul(mapped.y))
    .add(normal.mul(mapped.z))
    .normalize();
}
