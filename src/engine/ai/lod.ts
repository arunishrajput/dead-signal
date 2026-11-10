/**
 * AI level of detail (ARCHITECTURE §15, P13.6): which creatures run in full (*near*: physics,
 * perception, the navmesh), which move abstractly on the waypoint graph (*far*), and which are
 * despawned and tracked by the Director (*dormant*). Pure and allocation-free: the creature manager
 * calls `updateLods` at the brain rate and acts on each candidate's `next` (spawning bodies,
 * dropping them), then copies `next` into `current`.
 *
 * Rules (pinned by `lod.test.ts`):
 * - **Hysteresis.** Each boundary (near/far at `nearM`, far/dormant at `farM`) moves outward at
 *   `boundary + hysteresisM` and inward at `boundary − hysteresisM`, judged from `current`; a
 *   creature hovering on a boundary keeps its level. Jumps skip levels (a teleport to 300 m goes
 *   straight from near to dormant). Needs `nearM + hysteresisM < farM − hysteresisM`.
 * - **Engaged** creatures (chasing, the target in sight) are near up to `engagedMaxM`, with the same
 *   hysteresis around it; beyond it the plain rules apply.
 * - **Budget.** At most `maxNear` are near. Engaged candidates win first, then the closest, where a
 *   creature that is already near counts as `hysteresisM` closer (two creatures at about the same
 *   distance don't trade places every tick); ties keep the input order. The rest become far.
 */

export type AiLod = 'near' | 'far' | 'dormant';

export type AiLodTuning = {
  /** ARCHITECTURE §15: 60. */
  readonly nearM: number;
  /** 250. */
  readonly farM: number;
  /** E.g. 8: switch outward at nearM + h, inward at nearM − h (likewise at farM and engagedMaxM). */
  readonly hysteresisM: number;
  /** At most this many creatures are near at once; the closest win, the rest stay far. */
  readonly maxNear: number;
  /** A creature that is chasing / has the target in sight stays near whatever the distance, up to this. */
  readonly engagedMaxM: number;
};

export type LodCandidate = {
  readonly distanceM: number;
  readonly engaged: boolean;
  current: AiLod;
  /** Written by `updateLods`. */
  next: AiLod;
};

/**
 * Is a creature at `distanceM` inside `boundaryM`? From inside it leaves past `boundaryM + h`; from
 * outside it comes in below `boundaryM − h`.
 */
const inside = (distanceM: number, boundaryM: number, h: number, wasInside: boolean): boolean =>
  wasInside ? distanceM <= boundaryM + h : distanceM < boundaryM - h;

/** One creature's level by distance alone (no budget), with hysteresis against `current`. */
export function lodFor(t: AiLodTuning, distanceM: number, current: AiLod, engaged: boolean): AiLod {
  const h = t.hysteresisM;
  const wasNear = current === 'near';
  if (engaged && inside(distanceM, t.engagedMaxM, h, wasNear)) return 'near';
  if (inside(distanceM, t.nearM, h, wasNear)) return 'near';
  if (inside(distanceM, t.farM, h, current !== 'dormant')) return 'far';
  return 'dormant';
}

// Scratch for `updateLods`: indices of the candidates that want to be near and their sort keys,
// grown (doubled) only when a call has more candidates than ever before.
let wanting = new Int32Array(32);
let keys = new Float64Array(32);

const ensureCapacity = (count: number): void => {
  if (count <= wanting.length) return;
  let size = wanting.length;
  while (size < count) size *= 2;
  wanting = new Int32Array(size);
  keys = new Float64Array(size);
};

/**
 * The budget sort key: engaged first (a key offset beyond any distance), then by distance, a near
 * creature counting `hysteresisM` closer.
 */
const ENGAGED_OFFSET = -1e9;

/**
 * Decides `next` for every candidate (stable, allocation-free: sorts an internal index buffer, not
 * the input). See the module comment for the rules.
 */
export function updateLods(t: AiLodTuning, candidates: readonly LodCandidate[]): void {
  ensureCapacity(candidates.length);
  let count = 0;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i] as LodCandidate;
    c.next = lodFor(t, c.distanceM, c.current, c.engaged);
    if (c.next !== 'near') continue;
    wanting[count] = i;
    keys[count] =
      c.distanceM - (c.current === 'near' ? t.hysteresisM : 0) + (c.engaged ? ENGAGED_OFFSET : 0);
    count++;
  }
  const budget = Math.max(0, Math.floor(t.maxNear));
  if (count <= budget) return;

  // Insertion sort by key (stable: equal keys keep input order). Counts are tens at most.
  for (let i = 1; i < count; i++) {
    const index = wanting[i] as number;
    const key = keys[i] as number;
    let j = i - 1;
    while (j >= 0 && (keys[j] as number) > key) {
      wanting[j + 1] = wanting[j] as number;
      keys[j + 1] = keys[j] as number;
      j--;
    }
    wanting[j + 1] = index;
    keys[j + 1] = key;
  }
  for (let k = budget; k < count; k++) {
    (candidates[wanting[k] as number] as LodCandidate).next = 'far';
  }
}
