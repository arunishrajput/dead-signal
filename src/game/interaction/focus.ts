import type { Interactable, Point } from './registry';

/** Reused between picks: the cone's candidates, best first. */
export type ConeScratch = {
  items: Interactable[];
  cos: number[];
  dist: number[];
};

export function createConeScratch(): ConeScratch {
  return { items: [], cos: [], dist: [] };
}

/**
 * The cone pick (ARCHITECTURE §14): of `candidates`, the available one nearest the view's centre
 * whose point lies within `reachM` of the eye and within the cone (`cosCone` = cos of its half
 * angle) and which `sees` confirms (line of sight). Candidates are tried best first, so the sight
 * test runs only until one passes. `dir` is a unit vector. Allocation-free once `scratch` grew.
 */
export function pickInCone(
  eye: Point,
  dir: Point,
  candidates: readonly Interactable[],
  reachM: number,
  cosCone: number,
  sees: (item: Interactable, distM: number) => boolean,
  scratch: ConeScratch,
): Interactable | null {
  const { items, cos, dist } = scratch;
  let n = 0;
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i] as Interactable;
    const vx = item.point.x - eye.x;
    const vy = item.point.y - eye.y;
    const vz = item.point.z - eye.z;
    const d = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (d > reachM || d < 1e-4) continue;
    const c = (vx * dir.x + vy * dir.y + vz * dir.z) / d;
    if (c < cosCone || !item.available()) continue;
    // Insertion into the sorted prefix (a handful of candidates at most).
    let j = n;
    while (j > 0 && (cos[j - 1] as number) < c) {
      items[j] = items[j - 1] as Interactable;
      cos[j] = cos[j - 1] as number;
      dist[j] = dist[j - 1] as number;
      j--;
    }
    items[j] = item;
    cos[j] = c;
    dist[j] = d;
    n++;
  }
  let picked: Interactable | null = null;
  for (let i = 0; i < n; i++) {
    const item = items[i] as Interactable;
    if (sees(item, dist[i] as number)) {
      picked = item;
      break;
    }
  }
  // Drop references so removed interactables can be collected.
  for (let i = 0; i < n; i++) items[i] = undefined as unknown as Interactable;
  return picked;
}

/** What the `interact` action does this frame. */
export type UseStep = 'idle' | 'fire' | 'start' | 'hold' | 'cancel';

/** The press/hold machine's state (one per player). */
export type UseState = {
  /** The interactable being held for, or null. */
  holding: string | null;
  heldS: number;
  /** The hold it needs (taken when it started). */
  needS: number;
  /** A hold completed: nothing starts again until `interact` is released. */
  latched: boolean;
  /** A press with nothing in focus, still good for this long while `interact` stays held, s. */
  bufferedS: number;
};

export function createUseState(): UseState {
  return { holding: null, heldS: 0, needS: 0, latched: false, bufferedS: 0 };
}

/**
 * Press and hold-to-interact (GDD §11): a press uses a press-kind focus at once; on a hold-kind
 * one it starts a hold that fires after `holdS` of holding, cancelled by letting go or by the
 * focus moving to something else. After a hold fires, keeping `interact` held does nothing more.
 * A press with nothing in focus is kept `bufferS` while held: focus arriving then still starts it.
 */
export function stepUse(
  s: UseState,
  focus: string | null,
  holdS: number,
  pressed: boolean,
  held: boolean,
  dtS: number,
  bufferS = 0,
): UseStep {
  s.bufferedS = pressed ? bufferS : held ? Math.max(0, s.bufferedS - dtS) : 0;
  if (s.latched) {
    if (held) return 'idle';
    s.latched = false;
  }
  if (s.holding !== null) {
    if (!held || focus !== s.holding) {
      s.holding = null;
      s.heldS = 0;
      return 'cancel';
    }
    s.heldS += dtS;
    if (s.heldS < s.needS) return 'hold';
    s.holding = null;
    s.heldS = 0;
    s.latched = true;
    s.bufferedS = 0;
    return 'fire';
  }
  const press = pressed || (held && s.bufferedS > 0);
  if (!press || focus === null) return 'idle';
  s.bufferedS = 0;
  if (holdS <= 0) return 'fire';
  s.holding = focus;
  s.heldS = 0;
  s.needS = holdS;
  return 'start';
}
