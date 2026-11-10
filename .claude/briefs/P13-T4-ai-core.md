---
id: P13-T4-ai-core
task: P13.4 (+ the pure parts of P13.5 and P13.6)
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: worktree-agent-af5ba8c65112e6ef5
created: 2026-11-09
---

# Brief: the AI engine core: a hierarchical state machine, AI LOD switching, path following and steering, a waypoint graph

## Goal
Every creature (the Chudail in P13.7, the Pishach pack and the rest in P14) is built from the same game-agnostic parts in `src/engine/ai/`: a **typed hierarchical finite state machine** (BUILD_PLAN P13.4), the **AI LOD rules** that decide Near / Far / Dormant with hysteresis and a budget (P13.6's "LOD switching logic"), **path following and steering** that turn a navmesh path into smooth, believable movement (P13.5's "path following + steering, speed modes, turning"), and a **waypoint graph** for abstract far movement where no navmesh exists (P13.6). All pure TypeScript, allocation-free per tick, exhaustively unit-tested; the orchestrator wires them into creatures afterwards, so keep the contracts below.

## Read first
- `CLAUDE.md` (architecture rules: engine never imports game/content; no allocations in hot loops), `docs/CONVENTIONS.md`
- `docs/ARCHITECTURE.md` §4 (layers), §6 (Scheduler: phases, tick rates, fixed step), §15 (AI: Near ≤ 60 m full, Far 60–250 m abstract on a coarse waypoint graph, Dormant despawned; brain 5–10 Hz, locomotion every frame)
- `docs/GDD.md` §8.1 (the Chudail's states and speeds: chase 5.8 m/s upright, 7.2 m/s in all-fours bursts of at most 4 s), §9 ("Spawning: always out of line of sight, ≥ 25 m away")
- `src/engine/core/scheduler.ts` (the `System` shape), any small pure module with tests in `src/engine/` for style (e.g. `src/engine/core/clock.ts` + `clock.test.ts`)

## Files owned (ONLY these may be created or modified)
- `src/engine/ai/hfsm.ts`, `src/engine/ai/hfsm.test.ts` (new)
- `src/engine/ai/lod.ts`, `src/engine/ai/lod.test.ts` (new)
- `src/engine/ai/steering.ts`, `src/engine/ai/steering.test.ts` (new: path following + steering + speed modes)
- `src/engine/ai/waypoint-graph.ts`, `src/engine/ai/waypoint-graph.test.ts` (new)
- `.claude/briefs/P13-T4-ai-core.md` (this file)

Nothing else: not `package.json`, `PROGRESS.md`, `docs/**`, and not `src/engine/ai/perception.ts|scent.ts` (another worker's), `src/engine/nav/**` (another worker's). Need more? Write it under Blockers and stop.

## Interfaces / contracts to honor
```ts
// src/engine/ai/hfsm.ts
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
export type HfsmHistoryEntry<Id extends string> = { readonly from: Id; readonly to: Id; readonly atS: number; readonly reason: string };
export type Hfsm<Id extends string, Ctx> = {
  /** The active leaf. */
  readonly state: Id;
  /** Is `id` the active leaf or one of its ancestors? */
  is(id: Id): boolean;
  /** Evaluate transitions (outer before inner, '*' first, then definition order; the first that fires wins), at most `maxTransitionsPerTick` chained, then update active states. */
  tick(ctx: Ctx, dtS: number): void;
  /** Forced transition (an event: hit by iron, dawn); exits up to the common ancestor and enters down, then initial children. */
  go(to: Id, ctx: Ctx, reason: string): void;
  /** Seconds since the leaf (or the given active ancestor) was entered. */
  timeIn(id?: Id): number;
  /** "hunt/chase": labels from the top-level state to the leaf. Cached: no string building per tick unless the state changed. */
  label(): string;
  /** Newest last, at most `historySize` (a ring; `history()` may allocate, it's for debug). */
  history(): readonly HfsmHistoryEntry<Id>[];
  /** Back to the initial state (exits everything, enters the initial path). */
  reset(ctx: Ctx): void;
};
export function createHfsm<Id extends string, Ctx>(def: {
  readonly states: readonly StateDef<Id, Ctx>[];
  readonly transitions: readonly TransitionDef<Id, Ctx>[];
  readonly initial: Id;
  readonly historySize?: number;          // default 16
  readonly maxTransitionsPerTick?: number; // default 4
}): Hfsm<Id, Ctx>;
```
Semantics to pin down in tests: exit order innermost → common ancestor (exclusive), enter order common ancestor → target, then the target's `initial` chain down to a leaf; a transition to the active leaf itself exits and re-enters it; a transition to an ancestor of the active leaf exits down to it and re-enters its initial chain; definition errors (unknown parent, a composite without `initial`, an `initial` that isn't its child, cycles) throw at creation; the clock is the sum of `dtS` given to `tick` (no `Date`/`performance`).

```ts
// src/engine/ai/lod.ts
export type AiLod = 'near' | 'far' | 'dormant';
export type AiLodTuning = {
  readonly nearM: number;        // ARCHITECTURE §15: 60
  readonly farM: number;         // 250
  readonly hysteresisM: number;  // e.g. 8: switch outward at nearM + h, inward at nearM − h
  /** At most this many creatures are near at once; the closest win, the rest stay far. */
  readonly maxNear: number;
  /** A creature that is chasing / has the target in sight stays near whatever the distance, up to this. */
  readonly engagedMaxM: number;
};
export type LodCandidate = { readonly distanceM: number; readonly engaged: boolean; current: AiLod; /** written */ next: AiLod };
/** Decides `next` for every candidate (stable, allocation-free: sorts an internal index buffer, not the input). */
export function updateLods(t: AiLodTuning, candidates: readonly LodCandidate[]): void;
export function lodFor(t: AiLodTuning, distanceM: number, current: AiLod, engaged: boolean): AiLod;
```

```ts
// src/engine/ai/steering.ts
export type SpeedMode = 'still' | 'creep' | 'walk' | 'run' | 'sprint';
export type MoverTuning = {
  readonly speedsMps: Readonly<Record<SpeedMode, number>>;
  readonly accelMps2: number;
  readonly decelMps2: number;
  /** Max turn rate, deg/s (at walk; scaled down at higher speeds by `turnAtSpeed`). */
  readonly turnDegPerS: number;
  readonly turnAtSpeed: number;
  /** Corner look-ahead and arrival radius, m. */
  readonly lookAheadM: number;
  readonly arriveM: number;
  /** Slow down within this distance of the final point. */
  readonly slowRadiusM: number;
  /** Turn on the spot (no forward motion) when the target is more than this off the heading, deg. */
  readonly turnInPlaceDeg: number;
};
/** Mutable mover state (hot data, owned by the creature). */
export type Mover = {
  x: number; y: number; z: number;
  yawRad: number;
  speedMps: number;      // current ground speed along the heading
  mode: SpeedMode;
  /** The path: corners (xyz flat), count, index of the corner being approached. */
  readonly path: Float32Array; pathCount: number; pathIndex: number;
  /** Off-mesh link id per corner (null = plain), parallel to `path`. */
  readonly links: (string | null)[];
  arrived: boolean;
};
export function createMover(capacity?: number): Mover; // default 64 corners
/** Copies corners in (from a nav query result), resets the index. */
export function setPath(m: Mover, points: readonly { readonly x: number; readonly y: number; readonly z: number; readonly link: string | null }[]): void;
export function clearPath(m: Mover): void;
/**
 * One step along the path: advances corners within `arriveM` (look-ahead smoothing), turns toward the
 * steering target at the limited rate, accelerates toward the mode's speed (slowing near the end, turning
 * in place for sharp turns), moves x/z. `y` is left to the caller (ground snap). Returns the link id when
 * the mover reaches a corner that starts an off-mesh link (the caller handles the door), else null.
 */
export function stepMover(t: MoverTuning, m: Mover, dtS: number): string | null;
/** Seek a point directly (no path): same turning and speed rules. */
export function steerToward(t: MoverTuning, m: Mover, x: number, z: number, dtS: number): void;
/** Signed smallest angle from a to b, radians (−π, π]. */
export function angleDelta(a: number, b: number): number;
```

```ts
// src/engine/ai/waypoint-graph.ts: coarse graph for Far creatures (built by the game from roads/POIs later)
export type WaypointGraph = {
  addNode(id: string, x: number, z: number): number;            // returns index
  addEdge(a: number, b: number, bidirectional?: boolean): void;  // cost = length
  nearest(x: number, z: number): number;                         // −1 if empty
  /** A* from node a to b into `out` (node indices), returns count (0 = no route). Reuses internal buffers. */
  route(a: number, b: number, out: Int32Array): number;
  readonly size: number;
  node(i: number): { readonly id: string; readonly x: number; readonly z: number };
};
export function createWaypointGraph(): WaypointGraph;
/** Abstract travel along a route at `speedMps`: advances `progress` (metres along the route) and writes the position. */
export function travel(graph: WaypointGraph, route: Int32Array, count: number, progressM: number, out: { x: number; z: number }): { readonly done: boolean };
```

## Steps
- [x] s1. `hfsm.ts` + tests with a **toy creature** (a guard dog: `idle`, `patrol`, composite `alert` with `investigate` and `chase`, `flee`, and a `'*'` → `flee` transition): enter/exit order, nested initial, `is()`, `'*'` priority, outer-before-inner evaluation, self and ancestor transitions, `go()`, `timeIn`, `label()` (assert it doesn't rebuild the string between ticks without a change: e.g. the same string instance), history ring, `reset`, definition errors, the per-tick transition cap (a ping-pong pair stops after the cap).
- [x] s2. `lod.ts` + tests: thresholds with hysteresis both ways (no flicker at the boundary over many ticks), `maxNear` (closest win, stable ordering for ties), engaged creatures stay near up to `engagedMaxM`, dormant beyond `farM` (+ hysteresis), allocation-free (call it 10k times; no growth is fine to assert loosely or skip, but don't allocate in the loop).
- [x] s3. `steering.ts` + tests: follows an L-shaped path to the end and stops within `arriveM`; never exceeds the mode's speed or the turn rate; turns in place for a U-turn; slows near the end; reports a link id once when reaching a link corner; frame-rate independence (the same path at 30 and 120 Hz ends within a small distance of each other); `angleDelta` wrap-around.
- [x] s4. `waypoint-graph.ts` + tests: A* finds the shortest of two routes, unreachable returns 0, `nearest`, `travel` interpolates and reports `done`.
- [x] s5. `pnpm check` green (**`pnpm check`**, not bare `tsc`). Commit per step (`feat(ai): … [P13.4/sN]`, `[P13.6/sN]` for lod and the graph, `[P13.5/sN]` for steering). Write **Docs notes** in this brief (what ARCHITECTURE §15 should say about each module, with the semantics you pinned).

## Acceptance criteria
- [x] The four modules exist with the contracts above (you may add members, not rename), all unit-tested, the semantics listed pinned by tests.
- [x] No allocation in `tick`, `updateLods`, `stepMover`, `steerToward`, `route` (reused buffers), `travel`.
- [x] Engine layer only (no imports from `game`, `content`, `ui`, `app`; no three.js needed: plain numbers).
- [x] `pnpm check` passes.

## Docs notes
For ARCHITECTURE §15 (the four modules import nothing; all pure, allocation-free per tick):

- **`engine/ai/hfsm.ts`: the brain.** `createHfsm({ states, transitions, initial, historySize = 16, maxTransitionsPerTick = 4 })` compiles the definition into index tables once and throws on a bad one (no states, a duplicate or `'*'` id, an unknown parent/initial/transition state, a parent cycle, a composite without `initial`, an `initial` that isn't a direct child). Semantics:
  - No hook runs at creation. `state`/`is`/`label` already read the initial leaf, and the first `tick`/`go`/`reset` enters the initial path with `enter(ctx, null)`.
  - The clock (`nowS`) is the sum of the `tick` dts. A tick adds its dt, evaluates transitions, then calls `update` on the active states, outermost first.
  - Evaluation order: `'*'` transitions first, then the `from` = top-level active state, down to the leaf; definition order within each. The first passing guard fires and evaluation restarts, up to the cap per tick.
  - **`'*'` means "any other state":** it is skipped while its target is active, so `'* → flee'` doesn't re-enter every tick.
  - A transition exits innermost first up to the common ancestor (exclusive), enters down to the target, then follows its `initial` chain. `exit(ctx, to)` gets the transition's target, `enter(ctx, from)` the previous leaf.
  - A transition to the active leaf exits and re-enters it. A transition to an active ancestor is *local*: the ancestor stays (its `timeIn` runs on), the states below it exit and its initial chain is re-entered.
  - `timeIn(id?)` returns 0 for an inactive state. `label()` is a lookup into "parent/child" strings built at creation (no per-tick string work).
  - `history()` holds leaf → leaf entries `{from, to, atS, reason}` (reason: the transition's, else "from → to"; `go`'s reason; "reset"), newest last, in a preallocated ring.
- **`engine/ai/lod.ts`: AI LOD.** `lodFor(t, d, current, engaged)` and `updateLods(t, candidates)`, which writes `next`. The manager acts on it, then copies `next` into `current`.
  - Every boundary (near/far at `nearM`, far/dormant at `farM`, and the engaged limit `engagedMaxM`) moves outward at `boundary + hysteresisM` and inward at `boundary − hysteresisM`. A creature hovering on a boundary never flickers, and a jump can skip levels.
  - Budget: at most `maxNear` near. Engaged creatures win first, then the closest; a creature that is already near counts as `hysteresisM` closer, so near-equal creatures don't trade places. Ties keep input order and the losers become far.
  - Requires `nearM + h < farM − h` and `engagedMaxM < farM`.
- **`engine/ai/steering.ts`: locomotion.**
  - **Yaw convention = the player camera's** (three `rotation.y`): yaw 0 faces −Z, forward `(−sin, −cos)`, `yawToward(dx, dz) = atan2(−dx, −dz)`. Distances are horizontal, and `y` is the caller's ground snap.
  - Corners: a plain corner is passed within `lookAheadM` (that is the smoothing). A link corner is passed within `arriveM` and `stepMover` returns its id once, ending that frame's motion there. The last corner within `arriveM` is a hard stop: speed 0, `arrived = true`, `pathIndex = pathCount`.
  - Turn rate: `turnDegPerS` up to walk speed, ÷ `(1 + turnAtSpeed × (v/walk − 1))` above it (exported as `turnRateRadPerS`).
  - Target speed: the mode's speed. It drops to 0 when more than `turnInPlaceDeg` off target (the mover brakes, then turns on the spot). It is also capped by the slow-down ramp `v × r / slowRadiusM` (eased into the braking parabola where it would need more than `decelMps2`, so with slowRadiusM 2 and decel 10 the slow-down starts at about 2.3 m at run and 3 m at sprint), by `√(2·decel·r)`, and by the turning circle through the target (`ω·d / 2|sin off|`, so it never orbits).
  - Acceleration and braking use `accelMps2`/`decelMps2`. Frames are integrated in substeps of at most 1/60 s; at 30 and 120 Hz the L path ends within 0.01 m.
  - `setPath` drops corners past `capacity` (default 64: size it to the nav query's corner limit). `steerToward` seeks a point with the same rules, brakes inside `arriveM`, and doesn't touch the path or `arrived`.
- **`engine/ai/waypoint-graph.ts`: Far movement.** `addNode(id, x, z)` throws on a duplicate id. `addEdge(a, b, bidirectional = true)` costs the edge's length, ignores repeats and throws on a self-edge or a bad index.
  - `route` is A* with the straight-line heuristic (shortest routes, checked against Dijkstra), an indexed heap and stamp-invalidated buffers that grow once after nodes are added. It returns 0 for no route or a bad index, and throws a RangeError if `out` is too small (`size` always suffices).
  - `nearest` is a linear scan. Added: `indexOf(id)` and `routeLengthM(graph, route, count)`.
  - `travel(…, progressM, out)`: the caller advances `progressM += speed × dt`. It interpolates along the segments and is `done` once `progressM` reaches the route length (`out` = the last node), returning shared frozen results.
- **Wiring notes for P13.7.**
  - Check that the perception worker's `forwardYawRad` uses the same yaw convention as the mover.
  - When `stepMover` returns a link, hold the mover (e.g. mode `'still'`, or skip stepping) until the door is open.
  - Put the `MoverTuning`/`AiLodTuning` numbers in `src/content/tuning`.
  - The Chudail's "all-fours bursts ≤ 4 s" (GDD §8.1) belong to the brain (an `hfsm` sub-state with `timeIn`), switching `mode` between `run` (5.8) and `sprint` (7.2).

## Verification commands
```bash
pnpm check
pnpm test -- hfsm lod steering waypoint
```

## Out of scope
- Any creature, any game wiring, Rapier, the navmesh (another worker builds it), perception (another worker), docs and PROGRESS (the orchestrator writes them from your Docs notes).

## Blockers
_(none)_

## Resume Log
- 2026-11-09T18:30 created by orchestrator
- 2026-11-09T14:14Z s1 done: hfsm.ts (compiled index tables, lazy start, '*' skips an active target, local transitions to active ancestors, label paths prebuilt) + 28 tests on a guard dog; verified: pnpm check → green (162 files, 1402 tests)
- 2026-11-09T14:17Z s2 done: lod.ts (hysteresis on every boundary incl. engagedMaxM; budget: engaged first, then closest with the incumbent hysteresisM closer, ties by input order; insertion sort on module scratch) + 12 tests; verified: pnpm check → green (163 files, 1414 tests; 1 pre-existing biome info in src/ui/settings/menu-focus.ts)
- 2026-11-09T14:24Z s3 done: steering.ts (camera yaw convention, plain corners passed at lookAheadM, link corners and the end at arriveM, turn rate scaled above walk, turn in place, eased slow-down ramp + braking curve + turning-circle cap, ≤1/60 s substeps) + 16 tests; probe: L-path end 30 vs 120 Hz within 0.01 m; verified: pnpm check → green (164 files, 1430 tests)
- 2026-11-09T14:29Z s4 done: waypoint-graph.ts (A* with an indexed binary heap + stamp-invalidated buffers, one-way edges, indexOf, routeLengthM; travel returns shared frozen results) + 14 tests incl. A* vs Dijkstra on 5 random 40-node graphs; verified: pnpm check → green (165 files, 1444 tests)
- 2026-11-09T14:33Z s5 done: Docs notes written, acceptance ticked, status done; verified: pnpm check → green (165 files, 1444 tests); pnpm test src/engine/ai → 4 files, 70 tests (note: `pnpm test -- <patterns>` runs the whole suite in this vitest; pass the patterns without `--`)
