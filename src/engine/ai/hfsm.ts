/**
 * A typed hierarchical finite state machine (ARCHITECTURE §15 "Brain", P13.4): the brain of every
 * creature. States nest (a composite state has children and an `initial` child), transitions are
 * guarded by `when(ctx)` and evaluated outer before inner, and the machine keeps a debug label and
 * a short history. Game-agnostic and allocation-free per tick: the definition is compiled into
 * index tables once at creation; ticking reads them and the caller's guards.
 *
 * Semantics (pinned by `hfsm.test.ts`):
 * - **Start.** Creation needs no context, so no hook runs then: `state` already reads the initial
 *   leaf, and the initial path is entered (`enter(ctx, null)`, outermost first) by the first
 *   `tick`, `go` or `reset`.
 * - **Clock.** The sum of the `dtS` given to `tick` (no wall clock). A tick adds its `dtS` first,
 *   then evaluates transitions, then updates the active states, outermost first.
 * - **Evaluation order.** `'*'` transitions first (definition order), then those whose `from` is the
 *   top-level active state, then the next one down, … to the leaf (each in definition order). The
 *   first whose guard passes fires; evaluation restarts on the new configuration, at most
 *   `maxTransitionsPerTick` times per tick (a ping-pong pair stops at the cap).
 * - **`'*'` means "any other"**: a `'*'` transition is skipped while its target is active (the leaf
 *   or one of its ancestors), so `'* → flee'` doesn't re-enter `flee` every tick and `'* → alert'`
 *   doesn't reset `alert/chase`.
 * - **A transition** exits innermost first up to the common ancestor (exclusive), then enters from
 *   below the common ancestor down to the target, then the target's `initial` chain down to a leaf.
 *   `exit(ctx, to)` gets the transition's target; `enter(ctx, from)` the previous leaf.
 * - **To the active leaf itself**: exits and re-enters it (its `timeIn` restarts).
 * - **To an active ancestor**: a local transition: exits the states below it and re-enters its
 *   initial chain; the ancestor itself stays (no exit/enter, its `timeIn` runs on).
 * - **History** records leaf → leaf with the clock and the reason (a transition's `reason`, or
 *   `"<from> → <to>"`; `go`'s reason; `"reset"`).
 */

export type StateDef<Id extends string, Ctx> = {
  readonly id: Id;
  /** Nesting: the composite state this one lives in (none: top level). */
  readonly parent?: Id;
  /** For a composite state: the child entered when the composite is entered. Required if it has children. */
  readonly initial?: Id;
  /** Shown in debug labels (default: the id). */
  readonly label?: string;
  enter?(ctx: Ctx, from: Id | null): void;
  exit?(ctx: Ctx, to: Id): void;
  /** Called every tick for each active state, outermost first. */
  update?(ctx: Ctx, dtS: number): void;
};

export type TransitionDef<Id extends string, Ctx> = {
  /** A state (also matches while any of its descendants is active) or '*' (any). */
  readonly from: Id | '*';
  readonly to: Id;
  when(ctx: Ctx): boolean;
  /** Recorded in the history. */
  readonly reason?: string;
};

export type HfsmHistoryEntry<Id extends string> = {
  readonly from: Id;
  readonly to: Id;
  readonly atS: number;
  readonly reason: string;
};

export type Hfsm<Id extends string, Ctx> = {
  /** The active leaf. */
  readonly state: Id;
  /** Is `id` the active leaf or one of its ancestors? */
  is(id: Id): boolean;
  /** Evaluate transitions (outer before inner, '*' first, then definition order; the first that fires wins), at most `maxTransitionsPerTick` chained, then update active states. */
  tick(ctx: Ctx, dtS: number): void;
  /** Forced transition (an event: hit by iron, dawn); exits up to the common ancestor and enters down, then initial children. */
  go(to: Id, ctx: Ctx, reason: string): void;
  /** Seconds since the leaf (or the given active ancestor) was entered; 0 for an inactive state. */
  timeIn(id?: Id): number;
  /** "hunt/chase": labels from the top-level state to the leaf. Cached: no string building per tick unless the state changed. */
  label(): string;
  /** Newest last, at most `historySize` (a ring; `history()` may allocate, it's for debug). */
  history(): readonly HfsmHistoryEntry<Id>[];
  /** Back to the initial state (exits everything, enters the initial path). */
  reset(ctx: Ctx): void;
  /** The machine's clock: the sum of every `dtS` given to `tick`, seconds. */
  readonly nowS: number;
};

export type HfsmDef<Id extends string, Ctx> = {
  readonly states: readonly StateDef<Id, Ctx>[];
  readonly transitions: readonly TransitionDef<Id, Ctx>[];
  readonly initial: Id;
  /** Default 16; 0 keeps none. */
  readonly historySize?: number;
  /** Default 4. */
  readonly maxTransitionsPerTick?: number;
};

const DEFAULT_HISTORY_SIZE = 16;
const DEFAULT_MAX_TRANSITIONS_PER_TICK = 4;
/** The `from` of a transition from any state. */
const ANY = '*';

type MutableEntry<Id extends string> = { from: Id; to: Id; atS: number; reason: string };

// Typed-array reads below index within bounds by construction (state indices < n, depths < maxDepth);
// the `as number` casts only drop `noUncheckedIndexedAccess`'s `undefined`.

/**
 * Compiles a state machine. Throws on a bad definition: no states, duplicate or `'*'` ids, an
 * unknown parent, a parent cycle, a composite without `initial`, an `initial` that isn't a direct
 * child, an unknown machine `initial`, a transition naming an unknown state, or bad limits.
 */
export function createHfsm<Id extends string, Ctx>(def: HfsmDef<Id, Ctx>): Hfsm<Id, Ctx> {
  const states = def.states;
  const n = states.length;
  if (n === 0) throw new Error('hfsm: no states');
  const historySize = def.historySize ?? DEFAULT_HISTORY_SIZE;
  const maxPerTick = def.maxTransitionsPerTick ?? DEFAULT_MAX_TRANSITIONS_PER_TICK;
  if (!Number.isInteger(historySize) || historySize < 0) {
    throw new Error(`hfsm: historySize must be an integer ≥ 0 (got ${historySize})`);
  }
  if (!Number.isInteger(maxPerTick) || maxPerTick < 1) {
    throw new Error(`hfsm: maxTransitionsPerTick must be an integer ≥ 1 (got ${maxPerTick})`);
  }

  // --- Compile the states into index tables.
  const index = new Map<string, number>();
  const ids: Id[] = [];
  for (let i = 0; i < n; i++) {
    const s = states[i] as StateDef<Id, Ctx>;
    if (s.id === ANY) throw new Error(`hfsm: '${ANY}' is reserved and can't be a state id`);
    if (index.has(s.id)) throw new Error(`hfsm: duplicate state '${s.id}'`);
    index.set(s.id, i);
    ids.push(s.id);
  }
  const indexOf = (id: string, what: string): number => {
    const i = index.get(id);
    if (i === undefined) throw new Error(`hfsm: ${what} names unknown state '${id}'`);
    return i;
  };

  const parent = new Int32Array(n).fill(-1);
  const childCount = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = states[i] as StateDef<Id, Ctx>;
    if (s.parent === undefined) continue;
    const p = indexOf(s.parent, `the parent of '${s.id}'`);
    parent[i] = p;
    childCount[p] = (childCount[p] as number) + 1;
  }

  const depth = new Int32Array(n);
  let maxDepth = 0;
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let a = parent[i] as number; a >= 0; a = parent[a] as number) {
      if (++d >= n) throw new Error(`hfsm: parent cycle through '${ids[i]}'`);
    }
    depth[i] = d;
    if (d + 1 > maxDepth) maxDepth = d + 1;
  }

  const initialChild = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const s = states[i] as StateDef<Id, Ctx>;
    if (s.initial !== undefined) {
      const c = indexOf(s.initial, `the initial of '${s.id}'`);
      if (parent[c] !== i) throw new Error(`hfsm: '${s.initial}' is not a child of '${s.id}'`);
      initialChild[i] = c;
    } else if ((childCount[i] as number) > 0) {
      throw new Error(`hfsm: composite state '${s.id}' needs an initial child`);
    }
  }
  const machineInitial = indexOf(def.initial, 'the machine initial');

  // Every state's label path, built once: label() is a lookup, never string building.
  const pathLabel: string[] = [];
  for (let i = 0; i < n; i++) {
    let text = states[i]?.label ?? (ids[i] as string);
    for (let a = parent[i] as number; a >= 0; a = parent[a] as number) {
      text = `${states[a]?.label ?? ids[a]}/${text}`;
    }
    pathLabel.push(text);
  }

  // --- Compile the transitions: '*' ones, and per source state, each in definition order.
  const transitions = def.transitions;
  const targetOf = new Int32Array(transitions.length);
  const reasonOf: string[] = [];
  const star: number[] = [];
  const fromLists: number[][] = [];
  for (let i = 0; i < n; i++) fromLists.push([]);
  for (let k = 0; k < transitions.length; k++) {
    const t = transitions[k] as TransitionDef<Id, Ctx>;
    targetOf[k] = indexOf(t.to, `transition ${k}'s 'to'`);
    reasonOf.push(t.reason ?? `${t.from} → ${t.to}`);
    if (t.from === ANY) star.push(k);
    else fromLists[indexOf(t.from, `transition ${k}'s 'from'`)]?.push(k);
  }
  const starList = Int32Array.from(star);
  const byFrom = fromLists.map((list) => Int32Array.from(list));

  // --- Runtime state. `path[0..pathLen)` is the active configuration, top-level state first.
  const path = new Int32Array(maxDepth);
  let pathLen = 0;
  const scratch = new Int32Array(maxDepth);
  const enteredAt = new Float64Array(n);
  let nowS = 0;
  let started = false;

  const ring: MutableEntry<Id>[] = [];
  for (let i = 0; i < historySize; i++) {
    ring.push({ from: def.initial, to: def.initial, atS: 0, reason: '' });
  }
  let ringHead = 0; // the next slot to write
  let ringCount = 0;

  const leaf = (): number => path[pathLen - 1] as number;
  const isActive = (i: number): boolean => {
    const d = depth[i] as number;
    return d < pathLen && path[d] === i;
  };

  const record = (fromLeaf: number, reason: string): void => {
    if (historySize === 0) return;
    const e = ring[ringHead] as MutableEntry<Id>;
    e.from = ids[fromLeaf] as Id;
    e.to = ids[leaf()] as Id;
    e.atS = nowS;
    e.reason = reason;
    ringHead = (ringHead + 1) % historySize;
    if (ringCount < historySize) ringCount++;
  };

  const enterState = (i: number, ctx: Ctx, from: Id | null): void => {
    path[depth[i] as number] = i;
    pathLen = (depth[i] as number) + 1;
    enteredAt[i] = nowS;
    states[i]?.enter?.(ctx, from);
  };

  /** Exits innermost first until `keepLen` states remain active. */
  const exitTo = (keepLen: number, ctx: Ctx, to: Id): void => {
    while (pathLen > keepLen) {
      states[path[pathLen - 1] as number]?.exit?.(ctx, to);
      pathLen--;
    }
  };

  /**
   * Enters from the current `pathLen` down to `target` (the active prefix must be the target's
   * ancestors), then the target's initial chain down to a leaf.
   */
  const enterPath = (target: number, ctx: Ctx, from: Id | null): void => {
    const td = depth[target] as number;
    let a = target;
    for (let d = td; d >= pathLen; d--) {
      scratch[d] = a;
      a = parent[a] as number;
    }
    for (let d = pathLen; d <= td; d++) enterState(scratch[d] as number, ctx, from);
    for (let c = initialChild[target] as number; c >= 0; c = initialChild[c] as number) {
      enterState(c, ctx, from);
    }
  };

  const start = (ctx: Ctx): void => {
    started = true;
    pathLen = 0;
    enterPath(machineInitial, ctx, null);
  };

  const transition = (target: number, ctx: Ctx, reason: string): void => {
    const fromLeaf = leaf();
    const td = depth[target] as number;
    let keep = 0;
    if (isActive(target)) {
      // The active leaf: exit and re-enter it. An active ancestor: keep it, redo its initial chain.
      keep = target === fromLeaf ? td : td + 1;
    } else {
      // Keep the deepest active ancestor of the target (the common ancestor) and everything above.
      for (let a = parent[target] as number; a >= 0; a = parent[a] as number) {
        if (isActive(a)) {
          keep = (depth[a] as number) + 1;
          break;
        }
      }
    }
    exitTo(keep, ctx, ids[target] as Id);
    enterPath(target, ctx, ids[fromLeaf] as Id);
    record(fromLeaf, reason);
  };

  /** The first transition whose guard passes in the current configuration, or −1. */
  const pick = (ctx: Ctx): number => {
    for (let s = 0; s < starList.length; s++) {
      const k = starList[s] as number;
      if (!isActive(targetOf[k] as number) && transitions[k]?.when(ctx)) return k;
    }
    for (let d = 0; d < pathLen; d++) {
      const list = byFrom[path[d] as number] as Int32Array;
      for (let j = 0; j < list.length; j++) {
        const k = list[j] as number;
        if (transitions[k]?.when(ctx)) return k;
      }
    }
    return -1;
  };

  // Before the first tick/go/reset the configuration already reads as the initial path (no hooks).
  {
    let a = machineInitial;
    pathLen = (depth[a] as number) + 1;
    for (; a >= 0; a = parent[a] as number) path[depth[a] as number] = a;
    for (let c = initialChild[machineInitial] as number; c >= 0; c = initialChild[c] as number) {
      path[pathLen++] = c;
    }
  }

  return {
    get state() {
      return ids[leaf()] as Id;
    },
    get nowS() {
      return nowS;
    },
    is(id) {
      const i = index.get(id);
      return i !== undefined && isActive(i);
    },
    tick(ctx, dtS) {
      if (!started) start(ctx);
      nowS += dtS;
      for (let fired = 0; fired < maxPerTick; fired++) {
        const k = pick(ctx);
        if (k < 0) break;
        transition(targetOf[k] as number, ctx, reasonOf[k] as string);
      }
      // Re-read `pathLen` each step: an update hook may `go()` elsewhere.
      for (let d = 0; d < pathLen; d++) states[path[d] as number]?.update?.(ctx, dtS);
    },
    go(to, ctx, reason) {
      const target = indexOf(to, 'go()');
      if (!started) start(ctx);
      transition(target, ctx, reason);
    },
    timeIn(id) {
      const i = id === undefined ? leaf() : index.get(id);
      if (i === undefined || !started || !isActive(i)) return 0;
      return nowS - (enteredAt[i] as number);
    },
    label() {
      return pathLabel[leaf()] as string;
    },
    history() {
      const out: HfsmHistoryEntry<Id>[] = [];
      const first = (ringHead - ringCount + historySize) % Math.max(historySize, 1);
      for (let j = 0; j < ringCount; j++) {
        const e = ring[(first + j) % historySize] as MutableEntry<Id>;
        out.push({ from: e.from, to: e.to, atS: e.atS, reason: e.reason });
      }
      return out;
    },
    reset(ctx) {
      if (!started) {
        start(ctx);
        return;
      }
      const fromLeaf = leaf();
      exitTo(0, ctx, ids[machineInitial] as Id);
      enterPath(machineInitial, ctx, null);
      record(fromLeaf, 'reset');
    },
  };
}
