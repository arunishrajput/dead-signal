---
id: P13-T2-perception-memory
task: P13.2 + P13.3
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: worktree-agent-aefc0fa99918f1624  # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-09
---

# Brief: creature perception (sight, hearing, awareness, scent) and memory (blackboard, the player's habits, the AI save slice)

## Goal
The Chudail (P13.7) must *notice* the player believably (GDD §8.1: a 75° cone, 30 m, 40 m when your light is on, 6 m when you're crouched in darkness; excellent hearing, noise radius × 1.3) and *remember and learn*: where she last saw or heard you, which hiding-spot types fooled her, which routes you repeat, how you use the torch (GDD §7.5, §8.1 "She learns"). Build the **pure maths of perception** (engine, game-agnostic), the **per-creature blackboard**, the **player-habit tracker** (a system fed by events and the player's pose), and the **AI save slice v2** that persists the habits. Pure logic first, every formula unit-tested; the creature systems that call this are written later by the orchestrator (P13.7), so keep the contracts below exactly.

## Read first
- `CLAUDE.md` (architecture rules, DoD), `docs/CONVENTIONS.md`
- `docs/GDD.md` §7.4 (noise model), §7.5 (hiding), §7.2 (light makes you visible: 40 m vs 12–18 m), §8.1 (Chudail senses, learning), §8.2 (Pishach scent: your path over the last 30 s)
- `docs/ARCHITECTURE.md` §4 (layers), §6 (Scheduler, tick rates), §7 (state: hot data in mutable objects, never zustand), §8 (events), §15 (AI), §17 (save system: SaveSlice, versions, migrations)
- `src/game/events.ts` (`noise:emitted`, `flashlight:toggled`, `player:ears-covered`), `src/game/player/noise.system.ts` (a system shape to copy), `src/game/player/pose.ts`, `src/game/player/player-sim.ts`
- `src/game/save/slices.ts` (the `ai` stub at the bottom, the world slice's v1 → v2 migration as the pattern), `src/game/save/slices.test.ts`, `src/game/save/game-saves.ts`, `src/engine/save/` (the manager's contract)
- `src/game/GameRoot.tsx` (where per-game objects are created with `useState` and systems registered in effects)
- `src/content/schemas/prefab.schema.ts` (hide spot kinds: `almirah`, `under-charpai`, `water-tank`, `woodpile`)

## Files owned (ONLY these may be created or modified)
- `src/engine/ai/perception.ts`, `src/engine/ai/perception.test.ts` (new)
- `src/engine/ai/scent.ts`, `src/engine/ai/scent.test.ts` (new)
- `src/game/ai/memory.ts`, `src/game/ai/memory.test.ts` (new: the per-creature blackboard)
- `src/game/ai/habits.ts`, `src/game/ai/habits.test.ts`, `src/game/ai/habits.system.ts` (new: the player's habits and their tracker)
- `src/content/tuning/ai.ts` (new: habits and learning numbers)
- `src/game/save/slices.ts` (**only the AI section**), `src/game/save/slices.test.ts` (only AI tests), `src/game/save/game-saves.ts` (pass the habits to the AI slice)
- `src/game/GameRoot.tsx` (**minimal**: create the habits object, register the tracker system, pass it to `registerGameSlices`; expose `__DS__.state().ai.habits` or `__DS__.habits()`)
- `.claude/briefs/P13-T2-perception-memory.md` (this file)

Do not touch `package.json`, `PROGRESS.md`, `docs/**`, `src/engine/ai/hfsm.ts|lod.ts|steering.ts|waypoint-graph.ts` (another worker's), `src/engine/nav/**`, `src/game/ai/nav/**` (another worker's), or anything else. Need more? Write it under Blockers and stop.

## Interfaces / contracts to honor
Engine (no `game`/`content` imports; tuning types are defined here and the content files will satisfy them):
```ts
// src/engine/ai/perception.ts
export type Vec3Like = { readonly x: number; readonly y: number; readonly z: number };

export type SightTuning = {
  /** Full cone angle, degrees (GDD: 75). */
  readonly coneDeg: number;
  /** Range against an unlit, standing target, m (GDD: 30). */
  readonly rangeM: number;
  /** Range when the target's light is on / they stand in light, m (GDD: 40). */
  readonly litRangeM: number;
  /** Range against a crouched target in darkness, m (GDD: 6). */
  readonly crouchDarkRangeM: number;
  /** Seen at the cone's edge counts this much (1 at its centre), so the edge fills slowly. */
  readonly edgeWeight: number;
  /** Within this distance a target is noticed whatever the cone (touching distance), m. */
  readonly closeM: number;
};
export type HearingTuning = {
  /** Multiplies every noise radius (GDD: Chudail 1.3). */
  readonly radiusScale: number;
  /** Each blocked occlusion ray shrinks the effective radius by this factor (0–1). */
  readonly occlusionFactor: number;
};
export type AwarenessTuning = {
  /** Awareness gained per second at full sight (centre of the cone, close), 0–1 scale. */
  readonly sightGainPerS: number;
  /** Sight gain falls off with distance: gain × (1 − d/range)^falloffPow (≥ a floor). */
  readonly distanceFalloffPow: number;
  /** One noise heard at full strength adds this much at once. */
  readonly hearingImpulse: number;
  /** Seconds without a stimulus before awareness starts to decay. */
  readonly holdS: number;
  /** Decay per second after the hold. */
  readonly decayPerS: number;
  /** Thresholds the brain reads: suspicious (investigate), alerted (chase). 0 < suspicious < alerted ≤ 1. */
  readonly suspicious: number;
  readonly alerted: number;
};

/** What the perceiver knows about how visible the target is right now. */
export type TargetVisibility = {
  /** 0 (pitch dark) … 1 (torch on, or standing under a lamp). */
  readonly light01: number;
  readonly crouched: boolean;
};

/** Sight range against this target (interpolates rangeM → litRangeM by light; crouchDarkRangeM when crouched and dark). */
export function sightRangeM(t: SightTuning, v: TargetVisibility): number;
/** 0 outside the cone or beyond range; else the sight weight 0–1 (edge → edgeWeight, centre → 1), times distance falloff. Pure, no LOS. */
export function sightWeight(t: SightTuning, a: AwarenessTuning, eye: Vec3Like, forwardYawRad: number, target: Vec3Like, rangeM: number): number;
/** Is `target` inside the horizontal cone (half angle coneDeg / 2) around the forward yaw? */
export function inCone(eye: Vec3Like, forwardYawRad: number, target: Vec3Like, coneDeg: number): boolean;
/** Strength 0–1 a noise of `radiusM` at distance `distanceM` is heard with, after `blockedRays` of `totalRays` occlusion rays were blocked (0 when out of range). */
export function hearingStrength(h: HearingTuning, radiusM: number, distanceM: number, blockedRays: number, totalRays: number): number;
/** Advance awareness: `sight` is this tick's sightWeight (0 when unseen or LOS blocked), `heard` the strongest hearing strength this tick (0 if none), `sinceStimulusS` time since the last stimulus. Returns the new 0–1 value. */
export function integrateAwareness(a: AwarenessTuning, awareness: number, sight: number, heard: number, dtS: number, sinceStimulusS: number): number;
/** 0 calm, 1 suspicious, 2 alerted (with hysteresis: drops a level only below threshold × 0.8). */
export function awarenessLevel(a: AwarenessTuning, awareness: number, previous: 0 | 1 | 2): 0 | 1 | 2;
/** How lit the player is, 0–1: the torch (on: 1; focus beam the same), the nearest local lights by distance/range/intensity, an ambient term (moonlight, a lightning flash). Pure; the caller gathers the inputs. */
export function lightExposure(input: { readonly torchOn: boolean; readonly lamps: readonly { readonly distanceM: number; readonly rangeM: number; readonly intensity01: number }[]; readonly ambient01: number }): number;
```
```ts
// src/engine/ai/scent.ts: the target's trail (Pishach, P14), a fixed ring buffer, no allocation per push.
export type ScentTrail = {
  /** Records a position at sim time `tS` (call at a fixed rate, e.g. 2 Hz). */
  push(x: number, y: number, z: number, tS: number): void;
  /** The freshest trail point within `radiusM` of (x, z) younger than `maxAgeS`, written to `out`; false if none. */
  freshestNear(x: number, z: number, radiusM: number, nowS: number, maxAgeS: number, out: { x: number; y: number; z: number; tS: number }): boolean;
  /** The next point along the trail after the one at `tS` (following it toward the target); false at the head. */
  next(afterTS: number, out: { x: number; y: number; z: number; tS: number }): boolean;
  clear(): void;
  readonly length: number;
};
export function createScentTrail(capacity: number): ScentTrail;
```
Game:
```ts
// src/game/ai/memory.ts: one per creature, mutable (hot data), reset on despawn
export type StimulusKind = 'seen' | 'heard' | 'told';
export type CreatureMemory = {
  awareness: number;            // 0–1, integrated by the perception system
  level: 0 | 1 | 2;             // calm / suspicious / alerted
  sinceStimulusS: number;
  /** Last place the target was known to be, and how (null: never). */
  lastKnown: { x: number; y: number; z: number; atS: number; kind: StimulusKind } | null;
  lastSeenAtS: number;          // −Infinity if never
  /** The last N noises heard (ring, newest first via an accessor), with strength. */
  readonly heard: { push(x: number, y: number, z: number, strength: number, atS: number): void; latest(out: …): boolean; readonly count: number };
  /** Hide spot EntityIds she has seen the player enter (and when), for a sure search. */
  seenEntering: Map<string, number>;
  reset(): void;
};
export function createCreatureMemory(heardCapacity?: number): CreatureMemory;
export function remember(memory: CreatureMemory, kind: StimulusKind, x: number, y: number, z: number, atS: number): void;
```
```ts
// src/game/ai/habits.ts: the player's habits, shared by every creature, persisted (she learns across nights)
export type HideKind = 'almirah' | 'under-charpai' | 'water-tank' | 'woodpile';
export type PlayerHabits = {
  /** Successful hides per spot type (a creature searched near and missed the player there). */
  readonly hidesFooled: Record<HideKind, number>;
  /** Hides per spot type (any outcome). */
  readonly hidesUsed: Record<HideKind, number>;
  /** Coarse grid of how often the player passes each cell (routes), decayed over time; sparse. */
  readonly routes: Map<string, number>;
  /** Fraction of the recent window the torch was on (EMA), and toggles a minute. */
  torchOnShare: number;
  torchTogglesPerMin: number;
};
export function createPlayerHabits(): PlayerHabits;
export function recordHide(h: PlayerHabits, kind: HideKind): void;
export function recordFooled(h: PlayerHabits, kind: HideKind): void;
/** GDD §8.1: the chance she checks a spot of this kind she did NOT see you enter: base + step × fooled, capped. */
export function checkChance(h: PlayerHabits, kind: HideKind, t: AiTuning['learning']): number;
/** 0–1: how habitual the route through (x, z) is (for ambushes, P13.7/P14). */
export function routeHabit(h: PlayerHabits, x: number, z: number, t: AiTuning['routes']): number;
/** Serializable snapshot and back (for the save slice). */
export function habitsToSave(h: PlayerHabits): AiHabitsSave;
export function habitsFromSave(h: PlayerHabits, s: AiHabitsSave): void;
```
- `content/tuning/ai.ts` exports `AI_TUNING: AiTuning` with at least `learning: { base, step, cap }` (GDD: +20 % per fooled hide, capped at 80 %; pick a base and say why in a comment), `routes: { cellM, decayPerMin, sampleHz, maxCells }`, `torch: { emaS }`, `scent: { capacity, sampleHz, maxAgeS }` (GDD: 30 s).
- `habits.system.ts`: `createHabitsSystem({ habits, pose, events, tuning }): System` (`update` phase, low tick rate via the scheduler's `tickHz`), sampling the player's position into `routes`, the torch from `flashlight:toggled`, decaying. Hides are recorded by the hiding code later (P13.7) through `recordHide`/`recordFooled`: export them, don't invent hide events.
- AI save slice **v2**: `{ habits: AiHabitsSave }` with a migration from v1 `{}` (empty habits). Keep `createAiSlice` as the factory name; its signature becomes `createAiSlice(habits: PlayerHabits)`. P13.6 will bump it again to add creatures: leave room (an object schema, not a bare record).

## Steps
- [x] s1. `engine/ai/perception.ts` + tests: cone edges (just inside/outside the half angle, behind, above/below doesn't matter: horizontal), `sightRangeM` against GDD numbers (dark 30, lit 40, crouched-dark 6, and light01 between), `sightWeight` falloff and edge weight, `hearingStrength` (×1.3 radius, occlusion shrink, out of range = 0), `integrateAwareness` (fills under steady sight in the expected time, a noise impulse, hold then decay, clamped 0–1, frame-rate independent: the same result for 10 × 0.1 s and 100 × 0.01 s within a tolerance), `awarenessLevel` hysteresis, `lightExposure`.
- [x] s2. `engine/ai/scent.ts` + tests (ring wrap-around, freshest near, following `next` toward the head, age limit, no allocation in `push`).
- [x] s3. `game/ai/memory.ts` + tests.
- [x] s4. `content/tuning/ai.ts`, `game/ai/habits.ts` + tests (`checkChance` 0 fooled → base, +step each, capped; routes decay and sparse cap; save round trip).
- [x] s5. `game/ai/habits.system.ts` + a test driving it with a fake pose and events.
- [x] s6. AI slice v2 in `slices.ts`, the v1 → v2 migration, tests in `slices.test.ts`; `game-saves.ts` and `GameRoot.tsx` wiring (minimal); `__DS__` exposure of the habits.
- [ ] s7. `pnpm check` green (**`pnpm check`**, not bare `tsc`). Quick runtime sanity: `pnpm dev --port 5182`, load `?debug`, read `__DS__.state()` and see the habits change after walking and toggling the torch (a private headless Playwright script is fine; the MCP browser is shared). Commit per step (`feat(ai): … [P13.2/sN]` or `[P13.3/sN]`), then write **Docs notes** in this brief (what ARCHITECTURE §15/§17 and GDD §8.1 should say, with the numbers).

## Acceptance criteria
- [ ] Every exported function above exists with these names and is unit-tested; the GDD numbers are reproduced by tests.
- [ ] No allocation in per-tick paths (`integrateAwareness`, `sightWeight`, `push`, the system's update).
- [ ] An old save (AI v1 `{}`) loads (migration test); a new save round-trips the habits.
- [ ] `pnpm check` passes; no console errors at runtime.

## Verification commands
```bash
pnpm check
pnpm test -- perception scent memory habits slices
```

## Out of scope
- Rapier rays, the creature systems, the HFSM, steering, the navmesh, hiding itself (P13.7 calls `recordHide`/`recordFooled`).
- `content/creatures/*` (the Chudail's own numbers come with P13.7; your tests use local fixtures matching the GDD).
- Docs and PROGRESS (the orchestrator writes them from your Docs notes).

## Blockers
_(none)_

## Resume Log
- 2026-11-09T18:30 created by orchestrator
- 2026-11-09T19:43 s1 done: `engine/ai/perception.ts` (sight cone/range/weight, hearing with occlusion, awareness integrate + hysteresis levels, light exposure) + 32 tests; added `AwarenessTuning.distanceFloor` (the "≥ a floor" the contract names); verified: `pnpm check` → 162 files / 1406 tests passed, layers ok
- 2026-11-09T19:46 s2 done: `engine/ai/scent.ts` (Float64Array ring, `freshestNear` newest-first with an age cut, `next` oldest-first toward the head, restarts when time goes backwards) + 10 tests; perception.ts lint cleanup (Math.min/max); verified: `pnpm check` → 163 files / 1416 tests passed, no lint warnings in engine/ai
- 2026-11-09T19:47 s3 done: `game/ai/memory.ts` (blackboard, heard ring of 8 in one Float64Array, `remember` ignores older news and reuses `lastKnown`, plus `updateAwareness(memory, tuning, sight, heard, dt)` that keeps `sinceStimulusS`, awareness and level) + 10 tests; verified: `pnpm check` → 164 files / 1426 tests passed
- 2026-11-09T19:49 s4 done: `content/tuning/ai.ts` (`AI_TUNING`: learning 0.2 + 0.2/fooled, cap 0.8; routes 12 m cells, decay 0.02/min, 2 Hz, 512 cells, habitPasses 3, pruneBelow 0.05; torch EMA 120 s; scent 64 / 2 Hz / 30 s) and `game/ai/habits.ts` (`HideKind` derived from the prefab schema, hides, `checkChance`, routes pass/decay/evict/`routeHabit`, torch EMA + toggles a minute, `AiHabitsSaveSchema`, `habitsToSave`/`habitsFromSave`) + 15 tests; verified: `pnpm check` → 165 files / 1441 tests passed
- 2026-11-09T19:52 s5 done: `game/ai/habits.system.ts` (`createHabitsSystem({ habits, pose, events, tuning, torch? })`, `ai.habits`, update phase at `routes.sampleHz`; a pass per cell entered (not the spawn/load cell), routes fade, torch share + toggles from `flashlight:toggled`, optional `torch` read for its on-state; cell keys interned so a tick allocates nothing; `registerHabits(scheduler, deps)` also exposes `__DS__.state().ai.habits`) + 8 tests driving it through a real scheduler, a fake pose and the bus (kept in `habits.test.ts`, the owned test file); verified: `pnpm check` → 165 files / 1449 tests passed
- 2026-11-09T19:56 s6 done: AI slice v2 `{ habits: AiHabitsSave }` (`createAiSlice(habits)`, migration 1 → 2 adds empty habits, keeps any other v1 fields), `GameSliceDeps.habits`, GameRoot creates the habits with `useState`, passes them to `registerGameSlices` and registers the tracker with `registerHabits` (torch passed for its on-state); tests: habits round-trip, new game empty, v1 `{}` migrates, bad data rejected, a whole session restores the habits, a file with AI v1 loads with nothing learned; verified: `pnpm check` → 165 files / 1453 tests passed
