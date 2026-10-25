# ADR-0013: Terrain and streaming: a generic height recipe, worker chunks from a posted spec, pooled colliders
- **Status:** Accepted
- **Date:** 2026-10-25 · **Phase:** P4 (P4.2–P4.9)
- **Refines:** ARCHITECTURE §10 (which sketched `sampleHeight(x, z, world)` and per-chunk collider create/destroy)

## Context
Phase 4 builds the 2 × 2 km Kalaghat valley (GDD §6.1): deterministic heights that land the POIs, roads and river where the map wants them, streamed around the player in 64 m chunks with LOD and physics, a splat material, and world bounds, all within the PRD §6.1 budgets on both renderers. The constraints:
- `engine` may not import `content`, but the terrain must run identically on the main thread (gameplay queries, tests, the preview script) and in workers (chunk meshes).
- Roads and the river can't be decals on top of noise: a road has to hold a grade and sit on the ground, and the river has to stay below its banks and run under the bridge.
- **Rapier 0.19.2** (pinned by @react-three/rapier 2.2.0) corrupts its state when colliders are removed while the world runs: `physics.step` then panics with "unreachable" or overflows the stack. Bisected in P4.7: with removal the hold E2E failed about half the time under load, without it 24 of 24 repeats passed.
- The first splat material cost +7.3 ms of GPU time full-screen on the M4 Pro.

## Decision
- **A generic terrain recipe in `engine/procgen/terrain.ts`.** `createTerrain(spec)` takes plain data (bowl, noise layers, calm zones, ridges, terraces, pads, roads, channels, ground zones) and composes it in a fixed order: natural → terraces → pads → roads → channels. Roads and channels are **part of the height function**: their centerlines and heights are compiled once (grade-limited road heights with pins at pads and junctions; river beds kept below the banks and never rising downstream), then every height sample blends them in. `content/world/layout.ts` holds Kalaghat's authored data; `game/world/terrain-spec.ts` maps it to the spec.
- **Workers get the spec, not the content.** The main thread posts the spec and the chunk grid to the pool's `init`; `workers/chunkgen.worker.ts` only wires `terrainChunkJobs()` to `self`. Chunks come back as transferable typed arrays: 64/32/16 cells for LOD 0/1/2, skirts, apron normals, byte ground weights, and LOD-0 heights in Rapier's heightfield order. Cells split along Rapier's diagonal, so the LOD-0 mesh and the collider are one surface.
- **A streaming manager generic over chunk data** (`engine/streaming/chunk-streamer.ts`): round rings by nearest-point distance with hysteresis, priority by distance, view and movement (a missing collider first), cancellation, and two build budgets (8 per frame within 12 ms behind the loading screen, then 1 per frame within 1.5 ms). The `streaming` phase keeps running while paused.
- **Pooled heightfield colliders, never removed during play** (`game/world/terrain-colliders.ts`): a dropped chunk's collider is parked 10 km below the world, and the next chunk that needs one takes it back with its own shape (`setShape`). Only `dispose` removes them. The pool's size is bounded by the collider ring (at most 28 in the headless 10-minute walk). The player waits (`held`) when the collider under them isn't built yet.
- **The splat material** (`engine/render/tsl/splat.ts`): four ground layers from world XZ with height blending, UV-warp anti-tiling, shared normal maps, biplanar rock, and per-vertex noise; separate near (normal maps) and far materials; anisotropy 2. The tiling lattice was in the albedos themselves, so they are flattened at build time (frequency separation, the manifest's `flatten`).
- **Bounds:** a distance fog that hides the load edge and thickens toward the playable edge, four invisible walls, and a recovery teleport to the last safe spot (`player:out-of-bounds`).
- **The perf route** (`tests/e2e/perf-route.spec.ts`, `pnpm test:perf`) records every frame of a fly-through along the highway, the bazaar and the ridge road, alone and at 1920×1080, on Dev only.

## Consequences
- ✅ One terrain everywhere: worker heights match the main thread to float32, the preview script and the headless walk test use the same code, and a `?seed` change rebuilds the world consistently.
- ✅ Within budget at High on Dev (perf route, M4 Pro, 1920×1080, 3.06 km at 15 m/s, about three times sprint speed, both renderers): every frame on the 60 Hz vsync (max 16.8 ms); streaming p95 0.1 ms (max 1.3 ms); JS systems p95 0.4 ms; at most 52 draw calls and 111k triangles; the player never had to wait for ground. The start from a cold shader cache misses one vsync on WebGL (33 ms) and none on WebGPU. (With Playwright's tracing on, about one run in four had a ~95 ms stall outside the page; the perf config turns tracing off.) The splat costs +1.6 ms GPU full-screen, +0.8 ms in a horizon view.
- ⚠️ Colliders stay in memory up to the pool's peak size. Recheck the removal bug when @react-three/rapier moves to rapier 0.19.3+ (ARCHITECTURE §12), and switch back to removal if it's fixed.
- ⚠️ Changing a road or the river changes heights around it, so the layout is tuned against the preview (`pnpm world:preview`) and pinned by the layout tests.
- ⚠️ The perf route doesn't run on CI (SwiftShader frame times mean nothing), so a regression shows only when someone runs `pnpm test:perf`. P8 extends the route and adds `docs/PERF_LOG.md`. Texture arrays and per-tier anisotropy are left for P18.
- How we'd know it was wrong: seams between worker chunks, roads leaving the ground, falls through the terrain, or hitches on the perf route.

## Alternatives considered
- **An authored heightmap image:** it would hide the roads, pads and river in pixels, need re-exports for every routing change, and cap the resolution. The recipe keeps them as editable data.
- **Workers importing the content directly:** possible under the layer rules, but posting the spec keeps the worker generic and lets the main thread apply `?seed` and future overrides in one place.
- **Creating and removing colliders with the chunks:** the plan in ARCHITECTURE §10, and what P4.6 shipped, until the Rapier panic.
- **Triplanar ground everywhere, or a second rotated sample per layer for anti-tiling:** both looked slightly better and cost about twice the texture samples.
