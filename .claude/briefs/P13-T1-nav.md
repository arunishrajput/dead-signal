---
id: P13-T1-nav
task: P13.1
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-a14692ef4c4720a4d"          # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-09
---

# Brief: the tiled navmesh (navcat) built in a worker, streamed with the chunks, door links, queries, debug draw

## Goal
The creatures (P13.5–P13.7: the Chudail; P14: the Pishach pack) need to find their way over the open world: around buildings and trees, through doorways, up stairs and terraces, across chunk borders. Build a **tiled navmesh, one tile per 64 m chunk**, from the level's **collision geometry**, generated in a **`navmesh.worker`** and added/removed as the player moves, plus **off-mesh links for doors** and a **query API** the AI will call. It must work in the open world (`?level=world`, the default) and in the greybox test level (`?level=greybox`), where a cheap E2E can run. The library decision is made: **navcat 0.4.1** (`docs/adr/0007-navigation-navcat.md`, already installed and committed; read the ADR first, including its measured numbers).

## Read first
- `CLAUDE.md` (architecture rules, DoD), `docs/CONVENTIONS.md`
- `docs/adr/0007-navigation-navcat.md` (the decision, the benchmark config)
- `docs/ARCHITECTURE.md` §4 (layers: `engine` never imports `game`/`content`; workers may import `engine`), §6 (Scheduler phases, budgets), §10.2 (chunks, streaming, `ChunkHub`), §10.4 (POIs: `PoiBuild.colliders`, doors, `doorLinks()`), §12 (physics: collision groups, **pooled colliders parked 10 km below the world, never removed in play**), §15 (AI), §19 (`__DS__`)
- navcat's README (`node_modules/navcat/README.md`): "Navigation Mesh Generation" (steps 0–8), "Off-Mesh Connections", "Navigation Mesh Querying" (`findPath`, `findNearestPoly`, `findRandomPointAroundCircle`, `raycast`), "Custom Query Filters". The per-tile generation (`buildNavMeshTile` in `node_modules/navcat/dist/blocks.js`, used by `generateTiledNavMesh`) is **not exported**: copy the steps you need into our own code (the README encourages ejecting) and credit it in a comment.
- `src/engine/streaming/worker-host.ts`, `worker-pool.ts`, `src/workers/chunkgen.worker.ts`, `src/game/world/terrain-workers.ts` (how a typed worker is hosted and pooled here)
- `src/game/world/chunk-hub.ts`, `src/game/world/terrain-colliders.ts` (heightfields per chunk within 128 m, pooled/parked), `src/game/world/poi-colliders.ts`, `src/game/world/scatter-colliders.ts`, `src/game/world/door-system.ts` (`DoorLink`, `doorLinks()`), `src/game/world/WorldBuildings.tsx` (where the door registry lives), `src/game/world/WorldTerrain.tsx`
- `src/game/level/LevelScene.tsx`, `src/game/level/level-env.ts` (`LevelEnv`, shared with systems inside `<Physics>`), `src/game/level/LevelPhysics.tsx` (greybox colliders)
- `src/engine/physics/groups.ts`, `src/engine/physics/rapier.ts`, `src/engine/physics/ColliderDebug.tsx` (debug lines from reused buffers at 20 Hz: copy this pattern)
- `tests/e2e/fixtures.ts`, `tests/e2e/terrain.spec.ts` and `tests/e2e/doors.spec.ts` (world-spec patterns, CI-length polls, `simulateOnlyOnCI`)

## Files owned (ONLY these may be created or modified)
- `src/engine/nav/**` (new; game-agnostic: navcat wrapper, tile generation from triangles, shape triangulation, debug primitives) with unit tests `src/engine/nav/*.test.ts`
- `src/workers/navmesh.worker.ts` (new)
- `src/game/ai/nav/**` (new; game wiring: gathering collision shapes per tile, the tile streamer, door links, the debug draw component, systems, `__DS__.nav`) with tests
- `src/content/tuning/nav.ts` (new)
- `src/game/level/level-env.ts` (add `nav` to `LevelEnv`), `src/game/level/LevelScene.tsx` (create/mount the nav, provide it in the env)
- `src/game/world/WorldBuildings.tsx` (**minimal**: publish its door registry's `doorLinks()` and the POI builds' readiness to the nav; nothing else)
- `tests/e2e/nav.spec.ts` (new)
- `.claude/briefs/P13-T1-nav.md` (this file: ticks, Resume Log, the docs notes at the end)

Do **not** edit `package.json`/`pnpm-lock.yaml` (navcat is already installed), `PROGRESS.md`, `docs/**`, or any file not listed. If you truly need another file, stop and write it under Blockers.

## Interfaces / contracts to honor
The query API the AI will use (P13.5–P13.7 are written against it; keep the names; you may add members):
```ts
// src/engine/nav/nav-query.ts (or similar; engine layer, no game imports)
export type NavVec3 = { x: number; y: number; z: number };

/** A corner of a straight path. `link`: the off-mesh link this corner starts (a door's id), else null. */
export type NavWaypoint = { readonly x: number; readonly y: number; readonly z: number; readonly link: string | null };

export type NavPathResult = {
  readonly points: readonly NavWaypoint[];
  /** True when `to` couldn't be reached: the path ends at the nearest reachable point. */
  readonly partial: boolean;
};

export type NavQuery = {
  /** Is there a built tile under (x, z)? */
  covers(x: number, z: number): boolean;
  /** Nearest point on the mesh within `searchM` horizontally (default from tuning); false if none. */
  closest(p: NavVec3, out: NavVec3, searchM?: number): boolean;
  /** A straight path between the mesh points nearest `from` and `to`; null if either end is off the mesh. */
  path(from: NavVec3, to: NavVec3, maxPoints?: number): NavPathResult | null;
  /** A random point on the mesh reachable from `center`, within `radiusM`; false if none. */
  randomAround(center: NavVec3, radiusM: number, rand: () => number, out: NavVec3): boolean;
  /** Can an agent walk straight from a to b on the mesh (navcat's raycast)? */
  walkable(a: NavVec3, b: NavVec3): boolean;
  /** Bumps whenever a tile or a link is added or removed (holders of paths re-path). */
  readonly version: number;
};
```
- `LevelEnv` gains `readonly nav: NavQuery` (always present; in levels without tiles every query returns null/false).
- Door links: one bidirectional off-mesh connection per door through its doorway (from ~0.6 m outside to ~0.6 m inside along the door's `outward`), id = the door's EntityId, added when the door's POI is built near and its tiles exist, removed with them. A **locked** door's link is excluded from paths (a query filter, or remove/re-add on lock changes; poll `doorLinks()`, which returns live objects). Whether a door is open doesn't matter to paths: the AI opens it (`link` on the waypoint tells it to).
- Agent config (tuning, `content/tuning/nav.ts`): radius 0.35 m, height 1.8 m, climb 0.4 m, max slope 46°, cell 0.25 m, cell height 0.1 m, tiles = the world's chunks (64 m, the same grid origin as `chunkOriginX/Z`), a border of radius + 3 voxels, a build radius around the player of ~96 m (never beyond the terrain collider radius of 128 m: tiles need the collision geometry), hysteresis like the terrain's. Expose every number there; no magic numbers in code.
- Debug: `__DS__.nav` with at least `show(on)` (draws the navmesh's polygon edges near the player, and the last debug path, as lines; off by default; also a toggle in the Physics or a new Nav panel folder via `registerDebugFolder`), `path(from, to)` (returns the points and draws them), `stats()` (tiles built/pending/failed, worker build ms (mean, max), main-thread add ms (max), links connected/total, version), and `ready(x, z)` (a tile covers it). Add `nav` to `__DS__.state()` via `exposeDebugState`.

## Steps
- [x] s1. **Engine: tile generation from triangles** (`src/engine/nav/`): a pure function that takes a tile's triangles (world space, including a border margin), the tile coordinates and the config, runs navcat's generation steps (ejected from `navcat/blocks`), and returns plain `NavMeshTileParams`-like data (or null for an empty tile). Unit test: a flat 64 m tile with a box obstacle yields polygons that avoid the box (a point inside the box is not on the mesh; points around it are), and two adjacent tiles generated separately connect (a path crosses the border). Measure the time in the test output.
- [x] s2. **Engine: shapes → triangles** for what the levels' colliders use (heightfield in Rapier's column-major order, cuboid with rotation, capsule/cylinder as a coarse prism, trimesh/convex if the greybox uses them), pure and unit-tested (counts, winding: navcat wants counter-clockwise, y up).
- [x] s3. **Engine: the navmesh world + queries**: a wrapper owning a navcat `NavMesh` (tile size/origin from config) with `addTile(params)`, `removeTile(tx, tz)`, `addLink`/`removeLink`, and the `NavQuery` above (navcat's `findPath`/`findNearestPoly`/`findRandomPointAroundCircle`/`raycast`; mark off-mesh corners with their link id). Unit tests over tiles from s1.
- [x] s4. **The worker** (`src/workers/navmesh.worker.ts`, hosted like the chunk workers; one worker is enough): receives compact shape descriptions per tile (not triangle soup from the main thread), triangulates them (s2), generates (s1), posts the tile data back (structured clone; transfer typed arrays where you can). Jobs can be cancelled/superseded (a newer request for the same tile wins).
- [x] s5. **Game: gathering and streaming** (`src/game/ai/nav/`): a `nav.tiles` system that keeps tiles built within the build radius of the player and drops them beyond radius + hysteresis. A tile is requested once its collision geometry is in place: the terrain's heightfield for that chunk (world) and the POI colliders overlapping it (rebuild the tile when a POI's colliders arrive or are parked/unparked). Gather from the live static colliders (Rapier's `collidersWithAabbIntersectingAabb` over the tile + border is one way; skip parked colliders, door bodies (kinematic) and sensors) **and** add tree/rock obstacles from the chunk's scatter (trunk colliders only exist within 40 m of the player, the scatter covers every loaded chunk; radius from the trees/undergrowth tuning). Main-thread cost per frame: gathering and `addTile` sliced so a frame spends ≤ 0.5 ms on nav (measure `addTile`; slice or move work to the worker if it's more). Greybox: its colliders, same path.
- [x] s6. **Door links** from the door registry (`WorldBuildings.tsx` publishes `doorLinks()` to the nav: a minimal hook, e.g. a setter on the nav or a field in `LevelEnv`): add/remove with tiles, locked doors excluded, verified by a path that goes through the dhaba's front door into the hall and through the back-room door once it is unlocked.
- [x] s7. **Debug draw** (`NavDebug.tsx` or a system with reused growable line buffers, like `ColliderDebug.tsx`; only mounted/updated when shown; WebGPU-safe `LineBasicNodeMaterial`/`LineSegments`; no allocation per frame), `__DS__.nav`, `state().nav`, the panel toggle.
- [x] s8. **E2E** `tests/e2e/nav.spec.ts` (state-only, CI-capable with CI-length polls and `simulateOnlyOnCI`): greybox: a path between two far points exists, avoids the dark room's walls (or another obstacle), and every corner is on the mesh; world: at the dhaba, a path from the highway into the hall goes through the front door's link, and a path between two points in adjacent chunks crosses the chunk border (two tiles); no console errors. Mark world tests `test.slow()` like the other world specs.
- [x] s9. **Runtime check** with a dev server on **your own port** (`pnpm dev --port 5181`; the Playwright MCP browser is shared with other agents: prefer a private headless Playwright script under your scratchpad for screenshots): `?debug&spawn=dhaba` with `__DS__.nav.show(true)` on WebGPU and `?renderer=webgl`; screenshots of the mesh around the dhaba and a path through the door. Record worker build times (cold and warm), `addTile` max, tiles near the dhaba, and the frame-time impact with the debug draw off (`__DS__.perf()`), in the Resume Log.
- [ ] s10. `pnpm check` green (run **`pnpm check`**, not bare `tsc`), commit per step (`feat(nav): … [P13.1/sN]`), and at the end write **Docs notes** in this brief (what ARCHITECTURE §15 / §2 should say: modules, contracts, numbers, debug hooks) for the orchestrator.

## Acceptance criteria
- [ ] Tiles build in the worker, follow the player (added/dropped with hysteresis), and rebuild when a POI's colliders arrive; nothing leaks across a level unmount (worker terminated, tiles and debug geometry disposed).
- [ ] Paths cross chunk borders; door links route through doorways; locked doors are not used.
- [ ] Debug draw on both renderers (screenshots), off by default, zero draw calls when off.
- [ ] Main-thread nav cost ≤ 0.5 ms in any frame while walking (worker time not counted); no regression in `__DS__.perf()` with the debug draw off.
- [ ] Unit tests (generation, triangulation, queries) and `tests/e2e/nav.spec.ts` pass (`pnpm test:e2e -- nav --project=webgl` and webgpu locally; remember a throwaway Playwright config on another port if 4173 is busy: see PROGRESS Known Issues "Worktree workers").
- [ ] `pnpm check` passes; no console errors.

## Verification commands
```bash
pnpm check
pnpm test -- nav
pnpm build
# E2E (worktree: avoid port 4173 clashes; see Known Issues "Worktree workers")
pnpm --config.verify-deps-before-run=false exec playwright test tests/e2e/nav.spec.ts --project=webgl
```

## Out of scope
- Creatures, steering, path following, crowds (P13.5–P13.7, P14). Only the navmesh and its queries.
- Changing terrain, POI, collider pooling or door behaviour beyond publishing what the nav needs.
- Saving anything (the navmesh is rebuilt from the world).
- Docs and PROGRESS (the orchestrator writes them from your Docs notes).

## Blockers
_(none blocking; one decision for the orchestrator)_
- **Worker location (decided, revisit at merge).** `scripts/check-layers.ts` (ARCHITECTURE §4) lets `src/workers/*` import only `engine/procgen`, `engine/audio/dsp` and `engine/streaming/worker-host` at runtime, so `src/workers/navmesh.worker.ts` can't import `engine/nav` (the brief's Read first assumed "workers may import engine"). Neither file is mine to change, so the worker entry is **`src/engine/nav/navmesh.worker.ts`** (wiring only; the job handler is `engine/nav/tile-jobs.ts`, the pool `engine/nav/nav-workers.ts`), which passes the layer check as an engine module. To follow the `src/workers/` convention instead: add `'engine/nav'` to `RULES.workers.value` and to §4's worker line, move the file to `src/workers/navmesh.worker.ts` and change the `new URL('./navmesh.worker.ts', …)` in `nav-workers.ts` to `'../../workers/navmesh.worker.ts'`.

## Resume Log
- 2026-11-09T18:30 created by orchestrator
- 2026-11-09T19:52 s1 done: `engine/nav/{config,tile-gen,shapes,test-geometry}.ts`; navcat's per-tile steps ejected; solid shapes are filled (non-walkable) after their surfaces, else a closed box's inside reads as floor (Recast sees surfaces only); flat tile + box 103 ms cold in Vitest, two neighbouring tiles 57 + 41 ms; verified: `vitest run src/engine/nav` → 4/4, `pnpm check` → green (162 files, 1378 tests)
- 2026-11-11T00:50 s2 done: `engine/nav/triangulate.ts` (heightfields column-major along Rapier's (+x, +z) diagonal with a clip rect, boxes 12 tris, capsules/cylinders/balls as n-gon prisms, convex hulls by brute force) + `solidsOf`; verified: `vitest run src/engine/nav` → 11/11 (counts, outward winding, Rapier layout), `pnpm check` → green (163 files, 1385 tests)
- 2026-11-11T00:53 s3 done: `engine/nav/nav-query.ts` (the contract, verbatim) + `nav-world.ts` (`createNavWorld`: setTile/removeTile/hasTile (empty tiles count as built), addLink/removeLink/linkConnected/linkStats, clear; queries over navcat's findPath/findNearestPoly/findRandomPointAroundCircle/raycast; off-mesh corners carry their link id); 3×3 ADR-like chunks: generate mean 59 / max 76 ms, BV tree 0.31/0.52 ms, structuredClone of a built tile 0.66/0.73 ms, addTile 0.19/0.28 ms → the worker builds the BV tree and posts packed typed arrays (s4); verified: `vitest run src/engine/nav` → 20/20, `pnpm check` → green (164 files, 1394 tests)
- 2026-11-11T00:58 s4 done: `engine/nav/{tile-jobs,tile-pack,nav-workers,navmesh.worker}.ts`: the job triangulates (clip = tile + border), generates, builds the BV tree and packs the tile into 7 typed arrays (transferred); superseding = abort + `seq`; worker entry in `engine/nav` (see Blockers). Packed vs plain: structuredClone of a built tile 0.63 ms mean, packed transfer 0.03 ms + unpack 0.18/0.31 ms (mean/max) + addTile 0.18/0.32 ms. Also fixed `closest` to honour `searchM` horizontally (navcat matches polygons by AABB); verified: `vitest run src/engine/nav` 24/24, `pnpm check` green (165 files, 1398 tests)
- 2026-11-11T02:10 s5 done: `content/tuning/nav.ts` (zod in-file), `game/ai/nav/{nav-config,level-nav,gather,scatter-obstacles,nav-tiles,nav-step-times,LevelNav.tsx}`; `LevelEnv.nav`, `LevelScene` creates/mounts it, `WorldBuildings` publishes `pending` + doors and calls `poiChanged` on collider activation/park (a few lines). Rapier's AABB query sees colliders only after a step (probed), so a tile waits `settleSteps` physics steps (counted by a `fixed` system); drops, unpacks, adds, swaps, gather starts and slices are budgeted steps (first one always runs). Browser (dev, WebGL, dhaba, Chrome clock 0.1 ms): 14 tiles in ~2 s after play, worker mean 87 / max 190 ms cold, 40–47 ms warm; walking 60 s east: remove ≤ 0.2, unpack ≤ 0.3, add ≤ 0.3, gather slice 0.2, start 0.1 ms; frames over 0.5 ms: 2 of 3604 (a rebuilt tile's swap, 1.2–1.3 ms, of which navcat's removeTile 0.8 ms). Rebuilds 10/min walking (missing-neighbour ones only once that neighbour's tile is wanted). Greybox: 4 tiles + 12 empty in < 2 s. **Open perf item:** navcat's `removeTile` allocates a filtered link array per polygon per neighbour (`disconnectExternalLinks`); an allocation-free ejected removal would bring the swap under 0.5 ms. verified: `vitest run src/game/ai src/engine/nav` 14 + 24 tests (gather vs Rapier ray-casts on a heightfield, sensors/kinematic/dynamic/parked skipped), `pnpm check` green (168 files, 1412 tests)
- 2026-11-11T02:40 s6 done: `game/ai/nav/door-links.ts` (+ test): per door a closed-leaf box across its doorway in the tile's shapes (only while its POI's colliders are active) and one bidirectional link, id = EntityId, ends snapped to the first mesh point on each side from 0.6 m out to 1.5 m (a room's floor right behind its door can be furniture/eroded); added when both ends' tiles are built, the door active and unlocked, removed otherwise (polled at 2 Hz, `doorLinks()` live), re-probed when a rebuilt tile disconnects it; `poiChanged` also refreshes the doors. **The dhaba has no front door** (its hall is open-fronted): its doors are `back-room` (locked) and `pco` (open). Browser (dev, WebGL, `?spawn=dhaba`): links 2/2 connected; spawn → 1.5 m into the back room: partial while locked; after `__DS__.doors.lock(id, false)` complete through `poi:dhaba/door:back-room`. A 3 m probe found a point behind the PCO booth's back wall (bogus link), hence the 1.5 m cap. Open: a path to 1.5 m inside the booth resolves without its link (the target likely snaps outside the 2 × 2 m booth); check in the s9 debug draw. verified: `vitest run src/game/ai` 17/17, `pnpm check` green
- 2026-11-11T03:05 s7 done: `engine/nav/debug-lines.ts` (+ test: inner edges once, border colour, links, path, growable buffer) and `game/ai/nav/NavDebug.tsx` (`LineSegments` + `LineBasicNodeMaterial`, reused buffer, `lateUpdate` at 5 Hz, redrawn only when the mesh version, the path or the player's place (12 m) changed; mounted only while shown); `__DS__.nav.{show, path, stats, resetStats, ready, tiles, doors, scatterChunks}`, `state().nav`, the panel's Nav › mesh toggle. Browser (WebGL, dhaba, noon): draw calls 259 off → 260 on, frame 16.65 → 16.66 ms; path spawn → back room (unlocked) complete through its link, drawn; no console errors. verified: `vitest run src/engine/nav/debug-lines` 2/2, `pnpm check` green
- 2026-11-11T03:30 s8 done: `tests/e2e/nav.spec.ts` (state only, CI-length polls, `simulateOnlyOnCI`, world test `test.slow()`): greybox: 4 tiles, a path (−40, 25) → (40, −40) complete across both tile borders with every corner on the mesh, a path round the dark room never crossing its walls; world (`?spawn=dhaba`): ring built with the PCO link connected (the back room's left out while locked), a path from the spawn across the chunk border at x −832, the back room partial while locked and through `poi:dhaba/door:back-room` once unlocked (2 links then); no console errors. Added `__DS__.nav.closest(p, searchM)`. **The dhaba has no front door**, so the world test uses the back-room door. verified (throwaway config on port 4181, build into the scratchpad): `playwright test nav --project=webgl` 2 passed (18.3 s), `--project=webgpu` 2 passed (13.5 s), `CI=1 … --project=webgl` 2 passed (37.1 s); `pnpm check` green
- 2026-11-11T03:50 s9 done (dev server on 5181 via a scratchpad Vite config that adds the main checkout's `node_modules` to `server.fs.allow`: the worktree's symlinked `node_modules` 403s three's basis transcoder otherwise; private headless Playwright scripts). Screenshots `p13.1-nav-{dhaba,greybox}-{webgl,webgpu}.png` (scratchpad): the mesh round the dhaba (cyan edges, red borders at the canopy poles and the hall's plinth), the debug path into the back room through its link; the greybox's mesh round the room and tunnel. Numbers at the dhaba: 14 tiles; worker per tile cold mean 87 / max 190 ms (WebGL), 101 / 237 ms (WebGPU), warm 40–47 ms (WebGL), ~75 ms (WebGPU); main thread while walking 60 s (WebGL): remove ≤ 0.2, unpack ≤ 0.3, add ≤ 0.3, gather slice 0.2 ms, 2 of 3604 frames over 0.5 ms (a swap 1.2–1.3 ms); 40 s on WebGPU: unpack 0.3, gather 0.5, but remove up to 1.8, add/replace up to 2.4 ms in single frames, 7 of 2394 frames over 0.5 ms. Standing still: nav ≤ 0.1 ms a frame, 0 over budget; `__DS__.perf()` 60 fps, p95 17.6 (WebGL) / 17.4 ms (WebGPU); draw calls with the draw off are the scene's own (the draw is unmounted), +1 when shown. Greybox finding: its dark room's 1 m doorway erodes shut for a 0.35 m agent (path partial). No console errors anywhere.
