import type { Material, Object3D } from 'three/webgpu';
import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three/webgpu';

/** One mesh of a model's LOD, ready for shader instancing: float attributes in the LOD's space. */
export type BakedPart = {
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardMaterial;
};

const _m = new Matrix4();
const _inverse = new Matrix4();
const _normal = new Matrix3();
const _uv = new Matrix3();
const _v = new Vector3();

/**
 * Bakes a loaded model's LOD level (P5.4) into plain float geometry for shader instancing (and
 * vertex colours, when the model paints with them): each
 * mesh's transform relative to the level is applied to its positions and normals (meshopt
 * quantization keeps positions as normalized integers under a node scale), and a texture
 * transform on its base colour map (KHR_texture_transform, which quantized UVs use) is baked into
 * the UVs, since the instanced materials sample their maps with plain UVs. The caller owns
 * (disposes) the geometries; materials stay the model's.
 */
export function bakeLod(level: Object3D): BakedPart[] {
  level.updateWorldMatrix(true, true);
  _inverse.copy(level.matrixWorld).invert();
  const parts: BakedPart[] = [];
  level.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = object.material as Material | Material[];
    if (!(material instanceof MeshStandardMaterial)) return;
    const source = object.geometry as BufferGeometry;
    const position = source.getAttribute('position');
    const normal = source.getAttribute('normal');
    const uv = source.getAttribute('uv');
    const color = source.getAttribute('color');
    if (!position) return;
    _m.multiplyMatrices(_inverse, object.matrixWorld);
    _normal.getNormalMatrix(_m);
    const count = position.count;
    const p = new Float32Array(count * 3);
    const n = new Float32Array(count * 3);
    const t = new Float32Array(count * 2);
    const c = color ? new Float32Array(count * color.itemSize) : null;
    const map = material.map;
    if (map) map.updateMatrix();
    _uv.copy(map ? map.matrix : new Matrix3());
    for (let i = 0; i < count; i++) {
      _v.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(_m);
      p.set([_v.x, _v.y, _v.z], i * 3);
      if (normal) {
        _v.set(normal.getX(i), normal.getY(i), normal.getZ(i)).applyMatrix3(_normal).normalize();
        n.set([_v.x, _v.y, _v.z], i * 3);
      }
      if (uv) {
        _v.set(uv.getX(i), uv.getY(i), 1).applyMatrix3(_uv);
        t.set([_v.x, _v.y], i * 2);
      }
      if (color && c) {
        // Dequantized like the positions (meshopt stores colours as normalized integers).
        for (let k = 0; k < color.itemSize; k++)
          c[i * color.itemSize + k] = color.getComponent(i, k);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(p, 3));
    geometry.setAttribute('normal', new BufferAttribute(n, 3));
    geometry.setAttribute('uv', new BufferAttribute(t, 2));
    if (color && c) geometry.setAttribute('color', new BufferAttribute(c, color.itemSize));
    if (source.index) geometry.setIndex(source.index.clone());
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    parts.push({ geometry, material });
  });
  return parts;
}
