/**
 * Shelters (ARCHITECTURE §9.4, P7.4): roofed boxes (a room, a tunnel, later buildings' interiors)
 * that weather effects respect: no rain falls in one (P7.4), dust motes float only inside and
 * water drips from its eaves (P7.7). The CPU side answers point queries and picks the nearest few
 * (`nearest`, allocation-free); `createShelterNodes` packs those into uniforms each frame for
 * shaders.
 */
import { float, If, int, Loop, uniform, uniformArray } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { Vector4 } from 'three/webgpu';

/** A box side's bit in `ShelterBox.eaves`. */
export const SHELTER_SIDE = { minX: 1, maxX: 2, minZ: 4, maxZ: 8, all: 15 } as const;

/** A box with a roof over it: world min and max corners. */
export type ShelterBox = {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  /**
   * The roof's lowest edge, where the water leaves it (P10.5b; default `max[1]`): a gable's or
   * lean-to's eaves under a ridge the box reaches up to. Drips start here; rain uses the box.
   */
  readonly eaveY?: number;
  /** Which sides the water runs off (`SHELTER_SIDE` bits; default all four): drips line these. */
  readonly eaves?: number;
};

export type Shelters = {
  /** Adds a shelter; returns its remover. */
  add(box: ShelterBox): () => void;
  /** Whether (x, y, z) is under a shelter's roof (over its footprint, below its top). */
  covers(x: number, y: number, z: number): boolean;
  /**
   * The shelters within `rangeM` of (x, z) in plan (on each axis, as far as their footprint),
   * nearest first (ties in registration order), at most `max`, into `out`; returns how many.
   * Allocation-free once `out` and its scratch have grown to `max`.
   */
  nearest(x: number, z: number, rangeM: number, out: ShelterBox[], max: number): number;
  readonly count: number;
  /** Bumped by every add and remove (so a planner knows when to plan again). */
  readonly version: number;
  /** Calls `fn` for each shelter (no allocation). */
  forEach(fn: (box: ShelterBox) => void): void;
};

export function createShelters(): Shelters {
  const boxes: ShelterBox[] = [];
  let version = 0;
  // Squared plan distances of the picks in `nearest`, grown to its largest `max`.
  let dist = new Float64Array(16);
  return {
    add(box) {
      boxes.push(box);
      version++;
      return () => {
        const i = boxes.indexOf(box);
        if (i < 0) return;
        boxes.splice(i, 1);
        version++;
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
    nearest(x, z, rangeM, out, max) {
      if (max <= 0) return 0;
      if (dist.length < max) dist = new Float64Array(max);
      let n = 0;
      for (const b of boxes) {
        const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
        const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
        if (dx > rangeM || dz > rangeM) continue;
        const d = dx * dx + dz * dz;
        if (n === max && d >= (dist[n - 1] as number)) continue;
        // Insertion into the sorted picks (the farthest falls off when full).
        let i = n < max ? n++ : max - 1;
        while (i > 0 && (dist[i - 1] as number) > d) {
          dist[i] = dist[i - 1] as number;
          out[i] = out[i - 1] as ShelterBox;
          i--;
        }
        dist[i] = d;
        out[i] = b;
      }
      return n;
    },
    get count() {
      return boxes.length;
    },
    get version() {
      return version;
    },
    forEach(fn) {
      for (const b of boxes) fn(b);
    },
  };
}

export type ShelterNodes = {
  /** TSL: 1 where `p` is under a packed shelter's roof, else 0. */
  sheltered(p: Node<'vec3'>): Node<'float'>;
  /** Packs the nearest shelters within `rangeM` of (x, z), up to the maximum (`nearest`). */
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
  const picked: ShelterBox[] = [];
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
      const n = shelters.nearest(x, z, options.rangeM, picked, options.max);
      for (let i = 0; i < n; i++) {
        const b = picked[i] as ShelterBox;
        (lo[i] as Vector4).set(b.min[0], b.min[1], b.min[2], 0);
        (hi[i] as Vector4).set(b.max[0], b.max[1], b.max[2], 0);
      }
      count.value = n;
    },
    count,
  };
}
