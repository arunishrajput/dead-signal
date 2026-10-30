import type { SurfaceId } from '@content/world/surfaces';
import type { Matrix4 } from 'three/webgpu';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { KitPiece } from './kit-types';

/** A collision box in the placed (world or building) frame, ready for Rapier's `cuboid`. */
export type PlacedCollider = {
  readonly center: readonly [number, number, number];
  readonly half: readonly [number, number, number];
  readonly rotation: readonly [number, number, number, number];
  readonly surface: SurfaceId;
};

const _p = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();
const _c = new Quaternion();

/**
 * Every collider of the placed pieces in the placed frame (P10.1). Matrices are rigid (rotation
 * and translation); a piece's own box rotation (roof slopes, stair ramps) is composed with its
 * placement's.
 */
export function placeColliders(
  placed: readonly { readonly piece: KitPiece; readonly matrix: Matrix4 }[],
): PlacedCollider[] {
  const out: PlacedCollider[] = [];
  for (const { piece, matrix } of placed) {
    matrix.decompose(_p, _q, _s);
    for (const c of piece.colliders) {
      _p.set(c.center[0], c.center[1], c.center[2]).applyMatrix4(matrix);
      if (c.rotation) _c.fromArray(c.rotation);
      else _c.identity();
      _c.premultiply(_q);
      out.push({
        center: [_p.x, _p.y, _p.z],
        half: c.half,
        rotation: [_c.x, _c.y, _c.z, _c.w],
        surface: c.surface,
      });
    }
  }
  return out;
}
