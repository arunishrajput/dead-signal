import type { BufferGeometry } from 'three/webgpu';
import { Sphere } from 'three/webgpu';

/**
 * Sets a geometry's bounding sphere to the one round its bounding box (computing the box if it has
 * none): O(1) where `computeBoundingSphere` passes over every vertex twice (P17: the last step of
 * a big POI's props merge overran the streaming cap). Looser, never smaller: every vertex is
 * inside, so frustum culling and raycasts stay correct.
 */
export function boundingSphereFromBox(geometry: BufferGeometry): void {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const sphere = geometry.boundingSphere ?? new Sphere();
  if (!box || box.isEmpty()) {
    sphere.makeEmpty();
  } else {
    box.getBoundingSphere(sphere);
  }
  geometry.boundingSphere = sphere;
}
