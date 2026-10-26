/**
 * Shelters (ARCHITECTURE §9.4, P7.4): roofed boxes (a room, a tunnel, later buildings' interiors)
 * that weather effects respect: no rain falls in one (P7.4), dust motes float only inside and
 * water drips from its eaves (P7.7). The CPU side answers point queries; `createShelterNodes`
 * packs the nearest few into uniforms each frame for shaders.
 */
import { float, If, int, Loop, uniform, uniformArray } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { Vector4 } from 'three/webgpu';

/** A box with a roof over it: world min and max corners. */
export type ShelterBox = {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
};

export type Shelters = {
  /** Adds a shelter; returns its remover. */
  add(box: ShelterBox): () => void;
  /** Whether (x, y, z) is under a shelter's roof (over its footprint, below its top). */
  covers(x: number, y: number, z: number): boolean;
  readonly count: number;
  /** Calls `fn` for each shelter (no allocation). */
  forEach(fn: (box: ShelterBox) => void): void;
};

export function createShelters(): Shelters {
  const boxes: ShelterBox[] = [];
  return {
    add(box) {
      boxes.push(box);
      return () => {
        const i = boxes.indexOf(box);
        if (i >= 0) boxes.splice(i, 1);
      };
    },
    covers(x, y, z) {
      for (const b of boxes) {
        if (x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2] && y <= b.max[1]) {
          return true;
        }
      }
      return false;
    },
    get count() {
      return boxes.length;
    },
    forEach(fn) {
      for (const b of boxes) fn(b);
    },
  };
}

export type ShelterNodes = {
  /** TSL: 1 where `p` is under a packed shelter's roof, else 0. */
  sheltered(p: Node<'vec3'>): Node<'float'>;
  /** Packs the shelters within `rangeM` of (x, z), in registration order, up to the maximum. */
  pack(x: number, z: number): void;
  /** How many are packed. */
  readonly count: UniformNode<'int', number>;
};

export function createShelterNodes(
  shelters: Shelters,
  options: { readonly max: number; readonly rangeM: number },
): ShelterNodes {
  const lo = Array.from({ length: options.max }, () => new Vector4());
  const hi = Array.from({ length: options.max }, () => new Vector4());
  const loNode = uniformArray(lo, 'vec4');
  const hiNode = uniformArray(hi, 'vec4');
  const count = uniform(0, 'int');
  return {
    sheltered(p) {
      const hit = float(0).toVar();
      Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => {
        const a = loNode.element(i) as unknown as Node<'vec4'>;
        const b = hiNode.element(i) as unknown as Node<'vec4'>;
        const inX = p.x.greaterThanEqual(a.x).and(p.x.lessThanEqual(b.x));
        const inZ = p.z.greaterThanEqual(a.z).and(p.z.lessThanEqual(b.z));
        If(inX.and(inZ).and(p.y.lessThanEqual(b.y)), () => {
          hit.assign(1);
        });
      });
      return hit;
    },
    pack(x, z) {
      let n = 0;
      const range = options.rangeM;
      shelters.forEach((b) => {
        if (n >= options.max) return;
        const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
        const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
        if (dx > range || dz > range) return;
        (lo[n] as Vector4).set(b.min[0], b.min[1], b.min[2], 0);
        (hi[n] as Vector4).set(b.max[0], b.max[1], b.max[2], 0);
        n++;
      });
      count.value = n;
    },
    count,
  };
}
