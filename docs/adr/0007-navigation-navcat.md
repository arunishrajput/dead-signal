# ADR-0007: Navigation with navcat (pure JS), tiles built in a worker per chunk
- **Status:** Accepted
- **Date:** 2026-11-09 · **Phase:** P13
- **Refines:** ARCHITECTURE §2 (stack), §15 (AI: navigation)

## Context
Phase 13 gives the creatures a navmesh (BUILD_PLAN P13.1): one tile per 64 m chunk, built off the main thread from collision geometry, added and removed as the world streams, with door links and path queries. ARCHITECTURE §2 named recast-navigation (+ @recast-navigation/three) with "[verify in P13: vs navcat]".
- **Candidates:** recast-navigation-js 0.44.0 (Recast/Detour compiled to WASM; generators, tile cache, crowd) and navcat 0.4.1 (Recast/Detour's algorithms re-implemented in TypeScript by the same author; tiles as plain data, off-mesh connections, crowd blocks). Both MIT.
- **What we need:** a tile build that fits in a worker without stalling streaming; tiles that move from the worker to the main thread cheaply; path, nearest-point and random-point queries a few times a second for a handful of creatures; off-mesh links (doors); a debug draw; and no `three` import in our engine code (ADR-0008).
- **Measured** (Node 26 on the M4 Pro, scratchpad benchmarks, 2026-11-09). A synthetic 64 m chunk: 1 m terrain cells with 8 m of relief, 6 buildings and 80 tree trunks as boxes, 9.2k triangles. Cell 0.25 m, height 0.1 m, agent radius 0.35 m, height 1.8 m, climb 0.4 m, slope 45°, detail sampling 1.5 m.

| | navcat 0.4.1 | recast-navigation 0.44.0 |
|---|---|---|
| One tile, warm | **53–65 ms** (132 cold) | 620–630 ms (cell 0.3 m: 280–350 ms) |
| 2 × 2 tiles (128 m) | 248 ms | 2,480 ms |
| Path across 128 m (200 random pairs, all found) | 0.165 ms | **0.058 ms** |
| Tile to the main thread | `structuredClone` of plain objects, 1.4 ms (262 KB as JSON) | the tile's bytes out of WASM memory, then `addTile` |
| Start-up | none | WASM init 17 ms per worker and on the main thread |
| Robustness | — | with `detailSampleDist: 0`, "memory access out of bounds" in the WASM |

## Decision
- **navcat 0.4.1**, pinned exactly. It is a runtime dependency (`pnpm add navcat@0.4.1 --save-exact`); its dependency `mathcat` comes with it. We use `navcat` (core) and copy what we need from `navcat/blocks` (the per-tile generation steps are not exported). We never import `navcat/three`, which imports bare `three` (ADR-0008); the debug draw turns navcat's `createNavMeshHelper` primitives into our own geometry.
- **Tiles are built in `navmesh.worker`** from compact shape descriptions posted by the main thread (heightfields, boxes, capsules: the collision geometry). The worker triangulates them, runs the generation steps over the tile plus a border, and posts the tile's parameters back. The main thread runs `buildTile` + `addTile` (the BV tree is cheap) and `removeTile` as chunks stream out.
- **Queries run on the main thread** against the live navmesh, from the AI's systems, within their tick rates.

## Consequences
- ✅ About 10× faster tile builds than the WASM build in our setup, so tiles keep up with the collider ring while walking or sprinting.
- ✅ Plain-data tiles: no WASM memory to manage, nothing to destroy, the same code in the worker, the main thread and Vitest.
- ✅ The code is readable TypeScript, so its behaviour can be checked at the source when it surprises us.
- ⚠️ navcat is 0.x and young (0.4.1, November 2026): its API may change between minor versions. It is pinned; upgrades are deliberate.
- ⚠️ Queries are ~3× slower than Detour's (0.17 ms for a long path). That is fine at a few creatures re-pathing at 1–2 Hz, but a crowd (P14's pack of 3–5) should share path requests or use corridor updates (navcat's `pathCorridor` block) rather than re-pathing every tick.
- ⚠️ Node refs are invalidated when a tile is removed and re-added: anything holding a path checks `isValidNodeRef` or re-paths after a tile changes.
