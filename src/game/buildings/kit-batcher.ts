import { KIT } from '@content/buildings/kit';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import { boundingSphereFromBox } from '@engine/render/bounds';
import type { Matrix4 } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Color, Matrix3, Vector3 } from 'three/webgpu';
import type { KitPiece, KitSlot } from './kit-types';
import { kitUv } from './kit-uv';

/**
 * Incremental batching for the building kit (P10.2, ARCHITECTURE §10.4): `add` transforms one
 * placed piece into per-slot chunks (the per-vertex work: placed positions and normals, metre
 * UVs, paint, ground), `finish` concatenates every slot's chunks into one `BufferGeometry` (copies
 * and an index offset). So a POI can be batched a piece per frame slice (`prefab-builder.ts`), and
 * `batchKit` (kit-batch.ts) is this run in one go.
 *
 * Attributes per vertex: `position`, `normal` (placed), `uv` (metres, `kitUv` of the placed
 * position and normal, so textures run on across neighbouring pieces), `exposure` (0 indoors … 1
 * outdoors, from the piece), `paint` (vec4: linear rgb + peel 0–1; indoor faces take the paint's
 * `inside` colour) and `ground` (metres above the building's ground, for the grime band); 16-bit
 * indices up to 65 535 vertices per slot, else 32-bit.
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

export type KitBatcher = {
  /** Transforms one placed piece into its slots' chunks. */
  add(placed: PlacedPiece): void;
  /** Vertices added so far, over every slot. */
  readonly vertices: number;
  /** The slots that have pieces, in `KIT_SLOTS` order (what `finishSlot` can make). */
  slots(): KitSlot[];
  /**
   * One slot's geometry (pieces in the order added), or undefined if it has no triangles; its
   * chunks are released. A step of a sliced `finish`: no more `add`s after the first.
   */
  finishSlot(slot: KitSlot): BufferGeometry | undefined;
  /**
   * `finishSlot` as steps: it yields after copying about `verticesPerStep` vertices, so a big
   * building's slot doesn't make one long step (P17: the relay station's paint slot was 2.3 ms).
   */
  finishSlotSteps(
    slot: KitSlot,
    verticesPerStep: number,
  ): Generator<void, BufferGeometry | undefined, void>;
  /**
   * One geometry per slot that has triangles (in `KIT_SLOTS` order), pieces in the order added.
   * Once: the batcher is spent afterwards (its chunks are released).
   */
  finish(): Partial<Record<KitSlot, BufferGeometry>>;
};

/** One piece's share of a slot, placed. `index` is the piece's own (0-based), not copied. */
type Chunk = {
  readonly count: number;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly exposure: Float32Array;
  readonly paint: Float32Array;
  readonly ground: Float32Array;
  readonly index: Uint16Array | Uint32Array;
};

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

export function createKitBatcher(): KitBatcher {
  const chunks = new Map<KitSlot, Chunk[]>();
  const colors = new Map<string, readonly [number, number, number]>();
  let vertices = 0;
  let spent = false;

  const add = ({ piece, matrix, paint: p = DEFAULT_PAINT, groundY }: PlacedPiece): void => {
    if (spent) throw new Error('[kit] the batcher has finished');
    _nm.getNormalMatrix(matrix);
    const baseY = groundY ?? _origin.setFromMatrixPosition(matrix).y;
    const outside = linear(p.color, colors);
    const inside = linear(p.inside ?? KIT.interior, colors);
    const peel = Math.min(1, Math.max(0, p.peel));
    for (const slot of KIT_SLOTS) {
      const g = piece.parts[slot];
      if (!g) continue;
      const n = g.exposure.length;
      const position = new Float32Array(n * 3);
      const normal = new Float32Array(n * 3);
      const uv = new Float32Array(n * 2);
      const exposure = new Float32Array(n);
      const paint = new Float32Array(n * 4);
      const ground = new Float32Array(n);
      const turn = g.uvTurn === true;
      for (let i = 0; i < n; i++) {
        _p.fromArray(g.positions, i * 3).applyMatrix4(matrix);
        _n.fromArray(g.normals, i * 3)
          .applyMatrix3(_nm)
          .normalize();
        _p.toArray(position, i * 3);
        _n.toArray(normal, i * 3);
        kitUv(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, turn, uv, i * 2);
        const e = g.exposure[i] ?? 1;
        exposure[i] = e;
        const rgb = e === 0 ? inside : outside;
        paint[i * 4] = rgb[0];
        paint[i * 4 + 1] = rgb[1];
        paint[i * 4 + 2] = rgb[2];
        paint[i * 4 + 3] = peel;
        ground[i] = _p.y - baseY;
      }
      let list = chunks.get(slot);
      if (!list) {
        list = [];
        chunks.set(slot, list);
      }
      list.push({ count: n, position, normal, uv, exposure, paint, ground, index: g.indices });
      vertices += n;
    }
  };

  function* finishSlotSteps(
    slot: KitSlot,
    verticesPerStep: number,
  ): Generator<void, BufferGeometry | undefined, void> {
    spent = true;
    const list = chunks.get(slot);
    chunks.delete(slot);
    if (!list) return undefined;
    let vertexCount = 0;
    let indexCount = 0;
    for (const c of list) {
      vertexCount += c.count;
      indexCount += c.index.length;
    }
    if (indexCount === 0) return undefined;
    const position = new Float32Array(vertexCount * 3);
    const normal = new Float32Array(vertexCount * 3);
    const uv = new Float32Array(vertexCount * 2);
    const exposure = new Float32Array(vertexCount);
    const paint = new Float32Array(vertexCount * 4);
    const ground = new Float32Array(vertexCount);
    const index = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let v = 0;
    let k = 0;
    let sinceYield = 0;
    for (const c of list) {
      position.set(c.position, v * 3);
      normal.set(c.normal, v * 3);
      uv.set(c.uv, v * 2);
      exposure.set(c.exposure, v);
      paint.set(c.paint, v * 4);
      ground.set(c.ground, v);
      const src = c.index;
      for (let i = 0; i < src.length; i++) index[k + i] = (src[i] ?? 0) + v;
      v += c.count;
      k += src.length;
      sinceYield += c.count;
      if (sinceYield >= verticesPerStep && v < vertexCount) {
        sinceYield = 0;
        yield;
      }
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
    boundingSphereFromBox(geometry);
    geometry.name = `kit:${slot}`;
    return geometry;
  }
  const finishSlot = (slot: KitSlot): BufferGeometry | undefined => {
    const steps = finishSlotSteps(slot, Number.POSITIVE_INFINITY);
    let r = steps.next();
    while (!r.done) r = steps.next();
    return r.value;
  };

  const finish = (): Partial<Record<KitSlot, BufferGeometry>> => {
    if (spent) throw new Error('[kit] the batcher has finished');
    const out: Partial<Record<KitSlot, BufferGeometry>> = {};
    for (const slot of KIT_SLOTS) {
      const geometry = finishSlot(slot);
      if (geometry) out[slot] = geometry;
    }
    spent = true;
    return out;
  };

  return {
    add,
    get vertices() {
      return vertices;
    },
    slots: () => KIT_SLOTS.filter((slot) => chunks.has(slot)),
    finishSlot,
    finishSlotSteps,
    finish,
  };
}
