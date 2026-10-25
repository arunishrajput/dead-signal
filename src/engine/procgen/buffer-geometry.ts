import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import type { GeometryData } from './geometry';

/** Wraps `GeometryData` as three geometry (shares the arrays; dispose it with its mesh). */
export function toBufferGeometry(data: GeometryData): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}
