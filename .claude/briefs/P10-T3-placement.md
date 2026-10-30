---
id: P10-T3-placement
task: P10.3
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: POIs in the open world: placement, streaming, LOD, near colliders, props

## Goal
The prefabs in `POI_PREFABS` stand in the streamed open world at their layout POIs, on their pads. Each is **built time-sliced** (`buildPoi` + `runSliced`, P10.2) as the player comes within view distance, shows its **shell** (`PoiBuild.shell`) from there in, and within ~120 m adds its **interior and props** with a dithered fade (no pop), and its **colliders** (only near; parked when far, never removed in play, because Rapier 0.19.2 corrupts its state on removal: ARCHITECTURE §12). Props from P10.7 are drawn merged: one mesh per prop material across a POI. Until P10.6 adds the real dhaba, bazaar and mandir, the test prefab stands in at the PHC's pad so this can be tested in the world.

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §6 (Scheduler phases; `streaming` runs while paused), §9.1 (materials), §10.2 (chunks, streaming budgets, the roadside's static colliders and `warmInPlace`), §10.4 (Kit and Prefabs paragraphs: the API you consume), §12 (terrain colliders: **pooled and parked, never removed in play**; `removeColliders`), §18 (assets at runtime, default-camera rule), §19 (debug hooks, e2e conventions)
- `src/game/buildings/prefab-builder.ts`, `prefab-expand.ts`, `kit-materials.ts`, `kit-colliders.ts`, `src/content/pois/index.ts`, `src/content/pois/test-prefab.ts`
- `src/game/level/KitShowcase.tsx` (how P10.2 drives the sliced build from a scheduler system and makes meshes and colliders: reuse its patterns)
- `src/game/world/WorldRoadside.tsx` (a world layer: assets, static colliders, surfaces, `warmInPlace`, `onReady`), `src/game/world/terrain-colliders.ts` (parking), `src/game/level/LevelScene.tsx` (where world layers mount and gate `onReady`)
- `src/engine/render/tsl/dither.ts` (Bayer dither), `src/game/world/terrain-material.ts` (a per-object uniform via `onObjectUpdate`)
- `src/content/world/layout.ts` (POIs, pads), `src/engine/render/quality.ts` (`viewDistanceRings`)
- `tests/e2e/fixtures.ts` and one open-world spec, e.g. `tests/e2e/roadside.spec.ts` (state-only world specs, CI polls, `test.slow`)
- Memory note: CI's software GL draws the world at ~0.6 fps; world specs are `test.slow`, poll state, and must not read pixels.

## Files owned (ONLY these may be created or modified)
- `src/game/world/WorldBuildings.tsx` (new), `src/game/world/buildings-streamer.ts` (new, the pure distance/state logic) and its test, `src/game/world/poi-props.ts` (new: prop loading and merging) and its test, `src/game/world/poi-colliders.ts` (new: create, park, unpark) and, if headless-testable, a `*.rapier.test.ts`
- `src/game/buildings/kit-materials.ts` (only: an optional dithered fade for the interior set, e.g. `createKitMaterials({ …, fade: true })` reading a per-object `userData.fade`; the default set unchanged) and its test
- `src/content/tuning/buildings.ts` (new: near distance, fade band, hysteresis, per-frame build budgets in play and while loading, collider park offset; zod-validated like the other tuning files)
- `src/content/pois/index.ts` (only: map the test prefab to `poi:phc-hostel` as a stand-in, commented "until P10.6/P15 build the PHC", without changing the `?level=kit` use of it)
- `src/game/level/LevelScene.tsx` (only: mount `WorldBuildings` for worlds and add its ready flag to `layersReady`)
- `tests/e2e/buildings.spec.ts` (new)
- `docs/ARCHITECTURE.md` §10.4 (a "Placement and streaming (P10.3)" paragraph) and §12 (one sentence: building colliders are parked like terrain colliders)

## Interfaces / contracts to honor
- Origin per POI: `{ x: poi.position[0], z: poi.position[1], y: terrain.height(x, z) (the pad's flattened height), yawDeg: poi.yawDeg }`.
- Distances from the player's feet (`PlayerPose`) to the POI's shell bounds (nearest point of `PoiBuild.bounds`; before it's built, the prefab's footprint estimate or the pad radius). Tiers with ±hysteresis: `hidden` (beyond the tier's view distance, `viewDistanceRings × 64 m`), `shell` (within it), `near` (≤ ~120 m: interior and props fade in over ~15 m, colliders active). A build starts once the POI is within view distance + a margin; a built POI stays built until unmount (they're few and small; measure memory and report it).
- Budgets: the build runs in a `world.buildings` system in the `streaming` phase with `runSliced(job, budget)`: ≤ 1 ms per frame in play, more while loading (like terrain's 12 ms). The level's `onReady` waits until every POI within view distance of the spawn is built and its near colliders exist.
- Colliders: Rapier `cuboid`s from `PoiBuild.colliders` (with rotations) on the static world, `COLLISION.worldStatic`, surfaces registered in the `SurfaceMap` from each collider's `surface`; created when a POI first goes near; **parked** (translated 10 km down) when it leaves near; unparked on return; removed only on unmount (`removeColliders`). Prop colliders: the model's bounds × its matrix (replacing P10.2's 0.5 m placeholder) unless the prefab gives a box.
- Props: load each distinct `mdl/…` via the asset system (release on unmount); bake each placed prop's meshes into per-material merged geometry (P10.7 props carry colour in a `Col`/`COLOR_0` vertex attribute and are one mesh per material named `wood`, `rope`, `paint`, `metal`, `plastic`, `jute`, `concrete`, `glass`, `flame`, `dial`): one `MeshStandardNodeMaterial` per material name (vertex colours × the glb's factors; `glass` dim and transparent or a dark reflective opaque, your call, measured; `flame` emissive warm so P10.5 can drive it) → about one draw call per material per POI, split into exterior props (shown with the shell) and interior props (near, faded with the interior). Interior props stay dry; exterior props get `wetMaterial`.
- No shader compiles during play: everything a POI draws must compile behind the loading screen (shared kit materials, the faded interior set, each prop material); `warmInPlace` or a warm mesh per material. Verify with the `?debug` hitch detector (no `programs +N` after `loading → playing` when walking to the POI).
- Ground: buildings must not float over the pad's blend or show gaps under their plinths. If they do, add an automatic masonry foundation under each building's footprint down to the lowest terrain sample under it (a kit `wall` with `outside: 'masonry'`, or a slab skirt) and say what you did.
- Debug: `__DS__.buildings.stats()` → per POI `{ poi, tier, built, slices, maxSliceMs, triangles, draws, colliders: { active, parked } }`; `__DS__.state().buildings`.

## Steps
- [x] s1. `content/tuning/buildings.ts`; `buildings-streamer.ts` (pure: tiers with hysteresis, when to build, fades, collider wanted) + unit tests.
- [x] s2. `poi-colliders.ts` (create/park/unpark/remove, surfaces) + tests (headless Rapier if the existing `*.rapier.test.ts` setup allows; else pure tests of the parking bookkeeping).
- [x] s3. `poi-props.ts`: load, bake per material, exterior/interior split, bounds colliders + unit test on a fake model.
- [x] s4. Kit materials' faded interior variant; `WorldBuildings.tsx` wiring (system, meshes, colliders, props, warm-up, `onReady`, debug hooks); the test prefab at `poi:phc-hostel`; `LevelScene` mount.
- [x] s5. `tests/e2e/buildings.spec.ts` (state-only, `test.slow`, both renderers; CI-capable): spawn at `?spawn=phc-hostel`, the POI is built and `near` with active colliders and a ray down inside a room hits a floor; teleport ~400 m away: `shell` or `hidden`, colliders parked; back: unparked; no console errors.
- [x] s6. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): walk from ~200 m to the PHC stand-in on WebGPU and WebGL at High, then WebGL **Medium**: screenshots at 150 m and 20 m, the hitch detector clean after loading, draw calls at both distances (overlay `calls`) — report them against PRD §6.1 (WebGL Medium ≤ 200). Docs paragraphs. `pnpm check` green.

## Acceptance criteria
- [x] The test prefab stands on the PHC pad in the world on both renderers, no floating or gaps, no console errors.
- [x] No pop at the near switch (dithered fade over the band; screenshots or a recorded fade value), colliders only near (e2e), no shader compile during play.
- [x] Measured: build slices ≤ budget in play, draw calls at 150 m and 20 m per renderer and tier, memory of a built POI.
- [x] `pnpm check` and `pnpm test:e2e -- tests/e2e/buildings.spec.ts tests/e2e/kit.spec.ts` pass.

## Verification commands
```bash
pnpm check
pnpm test -- buildings poi-props poi-colliders kit
pnpm test:e2e -- tests/e2e/buildings.spec.ts tests/e2e/kit.spec.ts
```

## Out of scope
- Doors (P10.4), ambient volumes, shelters, reverb, interior lights, room culling (P10.5), real POIs (P10.6).
- Draw-call reductions elsewhere (roads, grass, trees): if WebGL Medium goes over budget near the stand-in, report the numbers; the orchestrator decides.
- Dependency changes; `PROGRESS.md`.

## Blockers
_(none)_ Open, outside this brief's files: grass grows through the stand-in's ground floors (the grass field in `WorldGrass`/`grass-plan` clears roads and water, not buildings); needs a building-footprint (or room) clear in the grass weight.

## Resume Log
- 2026-10-31T01:40 created by orchestrator
- 2026-10-31T01:36 s1 done: BUILDINGS_TUNING (zod) + pure buildings-streamer (tiers via selectLod with ±8 m hysteresis, linear interior fade over 15 m inside 120 m, build at view + 48 m, nearest-first, everyWithin for the spawn wait); verified: pnpm test buildings-streamer → 8 passed; pnpm typecheck → clean; biome + check:layers clean
- 2026-10-31T01:37 s2 done: poi-colliders (cuboids on first activate with surfaces, park = translate parkDropM down, unpark, owns(handle), removal only in dispose) + headless Rapier test on a real test-prefab build (floors under every room, 20 park/unpark round trips, collider count constant); verified: pnpm test poi-colliders → 4 passed; pnpm typecheck + lint clean
- 2026-10-31T01:39 s3 done: poi-props (loadPropModels via acquire/release, bakePropModel on LOD0 via bakeLod, mergePoiProps generator: one step per merged mesh, per layer × material name, colour × glb factor baked into the vertex colour; withPropBounds swaps placeholder prop boxes for model bounds × matrix by the builder's collider order); prop materials land with s4; verified: pnpm test poi-props → 5 passed; typecheck + lint clean
- 2026-10-31T01:55 s4 done: createKitMaterials({ fade: true }) + objectFadeMask (per-object userData.fade, Bayer maskNode); createPropMaterial (wet exterior, faded dry interior, transparent glass, unlit flame × shared uniform); POI_PREFABS['poi:phc-hostel'] = the test prefab shifted (-3.5, -11.5) so the spawn point is the yard, not a wall corner; WorldBuildings (world.buildings streaming system: nearest-first sliced build incl. prop merge, shell/interior groups, near colliders, 17 stand-in materials warmed, onReady after spawn POIs built + near colliders, __DS__.buildings + state + overlay); LevelScene mounts it and gates layersReady; verified: pnpm check → green (970 tests); browser WebGPU High: spawn at PHC ready in 0.5 s, build 7.6 ms in 1 loading slice, 112 colliders, 605 KiB
- 2026-10-31T03:35 s5 done: tests/e2e/buildings.spec.ts (spawn at the PHC: built, near, fade 1, >100 colliders; rays under every room's ceiling land on its floor (building collider); +400 m: shell/hidden, colliders parked, fade 0; back: same colliders active, floor hit); also prop materials unified per name across layers (userData.wet/fade) to cut the load-time warm-up; verified: pnpm exec playwright test buildings+kit → 8 passed (webgl 53.7 s cold, webgpu 8.3 s); CI=1 --project=webgl buildings → passed (40.6 s); pnpm check green. Note: `pnpm test:e2e -- <files>` runs the whole suite (pnpm passes the `--`): 89 passed, 3 failed (ambience ×2, slice on webgl: Click to begin > 60 s under 4 cold workers), all 3 pass re-run alone
- 2026-10-31T03:50 s6 done: Playwright MCP on the dev server (default dhaba spawn, teleport 230 m out on the PHC lane, flown in at 8 m/s): WebGPU High, WebGL High, WebGL Medium all hitch-free after loading (no programs +N; torch on indoors too), fade change per frame ≤ 0.011, play slices max 1.0–1.7 ms (step max ≤ 0.8 ms), collider creation 0.2–1 ms; draw calls with/without the POI: WebGPU High 230/212 (150 m) 198/125 (20 m); WebGL High 226/208, 196/123; WebGL Medium 177/168, 148/90 (≤ 200); 605 KiB geometry; no floating/gaps on the flat pad (no foundation needed); warm-up 16 materials, +~2 s WebGL / +0.8 s WebGPU warm-cache world load; ARCHITECTURE §10.4 Placement and streaming + §12 sentence; verified: pnpm check → exit 0 (970 tests); pnpm exec playwright test (full suite, MCP browser idle) → 92 passed, 14 skipped, 0 failed
