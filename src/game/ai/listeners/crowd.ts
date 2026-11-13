import type { ListenersTuning } from '@content/tuning/listeners';
import type { ListenerView } from './listener-renderer';
import type { ListenerSet, WorldFloor } from './placement';
import { headTurn, nearestRadio, POSE_LIE } from './placement';

/**
 * The Listeners' hot state (P14.6): typed arrays, one index per shade, owned by the Listeners'
 * systems (never React state). Positions, facings and poses start as placed; the broadcast moves
 * them (`behaviour.ts`). Heads always turn to the nearest radio.
 */
export type Crowd = ListenerView & {
  count: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  face: Float32Array;
  head: Float32Array;
  pose: Uint8Array;
  scale: Float32Array;
  variant: Float32Array;
  wakes: Uint8Array;
  /** Where the ground was last looked up for a moving shade (x, z). */
  groundX: Float32Array;
  groundZ: Float32Array;
  /** Sim time a shade was last stepped (or held still), s. */
  steppedS: Float64Array;
  /** Observation: in the view frustum now; seen by its last sight ray; tested since entering. */
  inView: Uint8Array;
  seen: Uint8Array;
  tested: Uint8Array;
  /** 1 while it may move this frame (awake, near, unobserved). */
  moving: Uint8Array;
  readonly radios: Float32Array;
  readonly floors: readonly WorldFloor[];
};

const FIELDS = [
  ['x', Float32Array],
  ['y', Float32Array],
  ['z', Float32Array],
  ['face', Float32Array],
  ['head', Float32Array],
  ['pose', Uint8Array],
  ['scale', Float32Array],
  ['variant', Float32Array],
  ['wakes', Uint8Array],
  ['groundX', Float32Array],
  ['groundZ', Float32Array],
  ['steppedS', Float64Array],
  ['inView', Uint8Array],
  ['seen', Uint8Array],
  ['tested', Uint8Array],
  ['moving', Uint8Array],
] as const;

type Field = (typeof FIELDS)[number][0];
type Arrays = { -readonly [K in Field]: Crowd[K] };

function allocate(capacity: number): Arrays {
  const out: Partial<Record<Field, Float32Array | Float64Array | Uint8Array>> = {};
  for (const [name, Type] of FIELDS) out[name] = new Type(capacity);
  // Every field was just filled in.
  return out as Arrays;
}

/** The crowd as placed. */
export function createCrowd(set: ListenerSet, tuning: ListenersTuning): Crowd {
  const arrays = allocate(set.count);
  const crowd: Crowd = { ...arrays, count: set.count, radios: set.radios, floors: set.floors };
  crowd.x.set(set.x);
  crowd.y.set(set.y);
  crowd.z.set(set.z);
  crowd.face.set(set.face);
  crowd.pose.set(set.pose);
  crowd.scale.set(set.scale);
  crowd.variant.set(set.variant);
  crowd.wakes.set(set.wakes);
  crowd.groundX.set(set.x);
  crowd.groundZ.set(set.z);
  for (let i = 0; i < crowd.count; i++) turnHead(crowd, i, tuning);
  return crowd;
}

/** Room for `capacity` shades (copies the arrays: debug's `stress`, never per frame). */
export function reserve(crowd: Crowd, capacity: number): void {
  if (capacity <= crowd.x.length) return;
  const next = allocate(Math.max(capacity, crowd.x.length * 2));
  for (const [name] of FIELDS) {
    const from = crowd[name];
    const to = next[name];
    (to as typeof from).set(from.subarray(0, crowd.count) as never);
    (crowd as Arrays)[name] = to as never;
  }
}

/** Appends a standing shade (debug `stress`); returns its index. */
export function addListener(
  crowd: Crowd,
  tuning: ListenersTuning,
  x: number,
  y: number,
  z: number,
  face: number,
  variant: number,
): number {
  reserve(crowd, crowd.count + 1);
  const i = crowd.count++;
  crowd.x[i] = x;
  crowd.y[i] = y;
  crowd.z[i] = z;
  crowd.face[i] = face;
  crowd.pose[i] = 0;
  crowd.scale[i] = 1;
  crowd.variant[i] = variant;
  crowd.wakes[i] = 1;
  crowd.groundX[i] = x;
  crowd.groundZ[i] = z;
  crowd.steppedS[i] = 0;
  crowd.inView[i] = 0;
  crowd.seen[i] = 0;
  crowd.tested[i] = 0;
  crowd.moving[i] = 0;
  turnHead(crowd, i, tuning);
  return i;
}

/** Turns shade `i`'s head toward its nearest radio (lying, the neck reaches less far). */
export function turnHead(crowd: Crowd, i: number, tuning: ListenersTuning): void {
  const x = crowd.x[i] ?? 0;
  const z = crowd.z[i] ?? 0;
  const r = nearestRadio(crowd.radios, x, z);
  if (r < 0) {
    crowd.head[i] = 0;
    return;
  }
  const lying = crowd.pose[i] === POSE_LIE;
  const max = ((lying ? tuning.head.maxTurnLyingDeg : tuning.head.maxTurnDeg) * Math.PI) / 180;
  crowd.head[i] = headTurn(
    crowd.face[i] ?? 0,
    x,
    z,
    crowd.radios[r * 3] ?? 0,
    crowd.radios[r * 3 + 2] ?? 0,
    max,
  );
}
