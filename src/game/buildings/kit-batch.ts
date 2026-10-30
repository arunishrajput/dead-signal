import { KIT } from '@content/buildings/kit';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import type { Matrix4 } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Color, Matrix3, Vector3 } from 'three/webgpu';
import type { KitPiece, KitSlot } from './kit-types';
import { kitUv } from './kit-uv';

/**
 * Batching for the building kit (P10.1, ARCHITECTURE §10.4): any number of placed pieces merge
 * into one `BufferGeometry` per surface slot, so a street of buildings draws in about one call per
 * slot. Build-time code (allocates its output; no per-frame use).
 *
 * Attributes per vertex: `position`, `normal` (placed), `uv` (metres, `kitUv` of the placed
 * position and normal, so textures run on across neighbouring pieces), `exposure` (0 indoors … 1
 * outdoors, from the piece), `paint` (vec4: linear rgb + peel 0–1; indoor faces take the paint's
 * `inside` colour) and `ground` (metres above the building's ground, for the grime band).
 */

/** A lime-wash: `#rrggbb` sRGB, how much has flaked off (0–1), and the rooms' colour. */
export type Paint = {
  readonly color: string;
  readonly peel: number;
  /** Indoor faces (exposure 0). Default `KIT.interior`. */
  readonly inside?: string;
};

export type PlacedPiece = {
  readonly piece: KitPiece;
  /** Piece frame → world (or building) frame: rotation and translation only. */
  readonly matrix: Matrix4;
  /** Default: `KIT.palette.white`, unpeeled. */
  readonly paint?: Paint;
  /** The ground the building stands on (y in the same frame). Default: the matrix's y. */
  readonly groundY?: number;
};

/** The extra attributes a kit material reads, with their item sizes. */
export const KIT_ATTRIBUTES = { exposure: 1, paint: 4, ground: 1 } as const;

const DEFAULT_PAINT: Paint = { color: KIT.palette.white ?? '#ffffff', peel: 0 };

const _p = new Vector3();
const _n = new Vector3();
const _nm = new Matrix3();
const _origin = new Vector3();
const _color = new Color();

/** Linear rgb of a `#rrggbb` sRGB colour (three's Color converts to the working space). */
function linear(hex: string, cache: Map<string, readonly [number, number, number]>) {
  let rgb = cache.get(hex);
  if (!rgb) {
    _color.set(hex);
    rgb = [_color.r, _color.g, _color.b];
    cache.set(hex, rgb);
  }
  return rgb;
}

export function batchKit(placed: readonly PlacedPiece[]): Partial<Record<KitSlot, BufferGeometry>> {
  const out: Partial<Record<KitSlot, BufferGeometry>> = {};
  const colors = new Map<string, readonly [number, number, number]>();
  for (const slot of KIT_SLOTS) {
    let vertexCount = 0;
    let indexCount = 0;
    for (const { piece } of placed) {
      const g = piece.parts[slot];
      if (!g) continue;
      vertexCount += g.exposure.length;
      indexCount += g.indices.length;
    }
    if (indexCount === 0) continue;

    const position = new Float32Array(vertexCount * 3);
    const normal = new Float32Array(vertexCount * 3);
    const uv = new Float32Array(vertexCount * 2);
    const exposure = new Float32Array(vertexCount);
    const paint = new Float32Array(vertexCount * 4);
    const ground = new Float32Array(vertexCount);
    const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let v = 0;
    let k = 0;
    for (const { piece, matrix, paint: p = DEFAULT_PAINT, groundY } of placed) {
      const g = piece.parts[slot];
      if (!g) continue;
      _nm.getNormalMatrix(matrix);
      const baseY = groundY ?? _origin.setFromMatrixPosition(matrix).y;
      const outside = linear(p.color, colors);
      const inside = linear(p.inside ?? KIT.interior, colors);
      const peel = Math.min(1, Math.max(0, p.peel));
      const turn = g.uvTurn === true;
      const n = g.exposure.length;
      for (let i = 0; i < n; i++) {
        const o = v + i;
        _p.fromArray(g.positions, i * 3).applyMatrix4(matrix);
        _n.fromArray(g.normals, i * 3)
          .applyMatrix3(_nm)
          .normalize();
        _p.toArray(position, o * 3);
        _n.toArray(normal, o * 3);
        kitUv(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, turn, uv, o * 2);
        const e = g.exposure[i] ?? 1;
        exposure[o] = e;
        const rgb = e === 0 ? inside : outside;
        paint[o * 4] = rgb[0];
        paint[o * 4 + 1] = rgb[1];
        paint[o * 4 + 2] = rgb[2];
        paint[o * 4 + 3] = peel;
        ground[o] = _p.y - baseY;
      }
      for (let i = 0; i < g.indices.length; i++) index[k + i] = (g.indices[i] ?? 0) + v;
      v += n;
      k += g.indices.length;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('exposure', new BufferAttribute(exposure, KIT_ATTRIBUTES.exposure));
    geometry.setAttribute('paint', new BufferAttribute(paint, KIT_ATTRIBUTES.paint));
    geometry.setAttribute('ground', new BufferAttribute(ground, KIT_ATTRIBUTES.ground));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.name = `kit:${slot}`;
    out[slot] = geometry;
  }
  return out;
}
