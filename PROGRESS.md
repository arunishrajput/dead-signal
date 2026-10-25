# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 4 (Terrain & chunk streaming)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P4.6 (terrain colliders)
- **Next action:** P4.6: heightfield colliders per inner chunk from `colliderHeights` (create/destroy with streaming), terrain surfaces for footsteps, a player safety hold until the collider under them exists, and a 10-minute walk E2E.
- **Waiting on user:** Nothing.
- **Last updated:** 2026-10-25, Phase 4 started

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | complete | `phase-01-done` |
| 2 | Player controller | complete | `phase-02-done` |
| 3 | Asset pipeline & procedural toolkit | complete | `phase-03-done` |
| 4 | Terrain & chunk streaming | in_progress | — |
| 5 | Roads, vegetation & scatter | not_started | — |
| 6 | Time of day & lighting | not_started | — |
| 7 | Weather & atmosphere | not_started | — |
| 8 | Post-processing & vertical slice | not_started | — |
| 9 | Audio engine | not_started | — |
| 10 | Buildings & interiors | not_started | — |
| 11 | Interaction & inventory | not_started | — |
| 12 | Game flow, save/load & menus | not_started | — |
| 13 | AI foundations (Chudail) | not_started | — |
| 14 | Creature roster & Horror Director | not_started | — |
| 15 | Narrative systems | not_started | — |
| 16 | Content: Prologue + Nights 1–2 | not_started | — |
| 17 | Content: Nights 3–5 + endings | not_started | — |
| 18 | Performance, polish & QA | not_started | — |
| 19 | Release | not_started | — |

## Current Phase: Tasks
_(Copied from `docs/BUILD_PLAN.md` at phase start and refined as needed. Add a `resume:` note under any task left `[~]`.)_

**Phase 4: Terrain & chunk streaming.** Goal: the 2×2 km valley exists: deterministic heights matching the GDD map, streamed chunks with LOD and colliders generated in workers, a TSL splat material, and world bounds, all within budget.
**Delegation plan:** none; every task runs inline, in order. The suggested parallel pair (P4.2 height function, P4.3 worker infra) shares the terrain contract that P4.1–P4.2 define, so splitting it would cost more briefing than it saves.
**Layering plan:** the generic terrain recipe (noise base, ridges, channels, pads, carved roads, splat masks) and chunk generation live in `engine/procgen` (worker-safe, no content imports); `content/world/layout.ts` holds the authored Kalaghat data; `game/world` maps the layout to the engine's terrain spec, which the main thread posts to the workers.

- [x] **P4.1 World definition.** `content/world/layout.ts`: bounds, chunk size, seed, POI anchors (GDD §6.1 coordinates, flatten radii and heights), road control points, river path, biome rules, exclusion zones. Zod-validated. **AC:** schema tests; layout matches the GDD map.
  - Done: `WorldLayoutSchema` (`content/schemas/world.schema.ts`) + `KALAGHAT` (`content/world/layout.ts`): 15 POIs at the GDD coordinates with pads, 6 roads, the Syahi Gad (bed heights falling downstream), 2 ridges, 7 biome zones with ground mixes, exclusions, spawn at the dhaba. 15 tests in `game/world/layout.test.ts` (content may not import vitest). They caught the Kaal Ghat pad ending 4 m short of the bank; the river point moved east.
- [x] **P4.2 Height function.** A pure `sampleHeight` (bowl + fbm hills + ridges + river valley + POI flattening + road carving with smooth shoulders); `scripts/world/preview.ts` renders a heightmap and layout PNG for visual review (Claude inspects it). **AC:** determinism tests; the preview PNG is committed to `docs/images/` and shows the valley, river, ridge and POI pads.
  - Done: `engine/procgen/terrain.ts` (generic recipe: bowl + warped hills + rim mountains, calm zones, valley floor fill, ridges, terraces, pads, roads with grade-limited heights and slope-limited cuttings, river channels with auto-lowered beds; 4 ground weights) + `spline.ts` (centripetal Catmull-Rom) + `segment-grid.ts`; `game/world/terrain-spec.ts` maps the layout. `pnpm world:preview` (Vite module runner, `--region/--labels` for routing) → `docs/images/world-preview.png`. 0.8 µs/sample. Tuning against the preview changed the layout: pads default to the natural height (only the chowk 0 and the relay 120 are pinned; town pads 1.5/1/−1), the SW rim is a low smooth pass (dhaba 44 m), the relay ridge is 420 m wide with a zigzag service road (15%), a terrace-hill and a scar-hill ridge, river walls steeper. 34 new tests (determinism, pads, roads on the ground and within grade, river below its banks and under the bridge, rim heights, splat).
- [x] **P4.3 Worker generation.** `workers/chunkgen.worker.ts` + `engine/streaming/worker-pool.ts` (size = clamp(hwConcurrency − 1, 1, 4)): positions, normals and splat weights for LOD 0/1/2, transferable buffers, a typed message protocol, cancellation. **AC:** tests run generation in Node (the same code path); worker round-trip in the browser.
  - Done: `engine/procgen/terrain-chunk.ts` (grid per LOD 64/32/16 cells, apron normals, byte ground weights, skirts, LOD-0 collider heights in Rapier order; cells split along Rapier's diagonal, checked with a headless saddle probe), `engine/streaming/worker-pool.ts` + `worker-host.ts` (typed protocol, FIFO one job per worker, abort = dequeue or drop the late result), `workers/chunkgen.worker.ts` (wiring only). `?level=world` (`content/levels/world.ts`, `WORLDS`), `resolveLevel` builds the `OpenWorld` and POI markers; `?spawn=<poi>` and `?seed` act; `WorldTerrain` owns the pool and exposes `__DS__.terrain.generate`. Layer rule: workers may import `engine/streaming/worker-host`. 37 new tests (chunk geometry, seams, winding, pool ordering/cancel/errors/dispose, end-to-end pool → host → chunk identical to a direct call, level resolution). Browser (WebGPU, dev): round trip ✔, worker heights = main thread to float32, LOD 0 7–11 ms / LOD 1 1.9 ms / LOD 2 0.5 ms per chunk, 12 LOD-0 chunks in 21 ms on 4 workers; console: the 2 known library warnings.
- [x] **P4.4 Streaming manager.** The chunk lifecycle (§10.2), rings per tier, hysteresis, priority queue, per-frame budget, cancellation; a debug overlay with the chunk grid colored by state. **AC:** unit tests with a fake clock (load/unload ordering, budget adherence, cancellation); no chunk thrash when walking along a boundary.
  - Done: `engine/streaming/chunk-streamer.ts` (round, nearest-point rings with hysteresis for load/LOD/collider, priority by distance + view + movement + missing collider, loading vs play build budgets, cancellation, retries, `settled`, snapshot) + `grid-overlay.ts` (`?debug` chunk map); `WorldTerrain` runs `world.streaming` around the new `PlayerPose`; the level's `onReady` waits for the spawn area; the `streaming` phase now runs while paused (loading screen). `?spawn=` also moves the `spawn` marker. 14 fake-clock tests (ordering, round area + LOD rings, 1 build/frame, budget cut-off, max in flight, view priority, cancel + unload, old LOD kept until the new one is built, collider drop, no thrash, retry, settled, snapshot, dispose). Browser (WebGPU + WebGL, dev): spawn area ready in ~0.7 s (36 active, 22 colliders), 760 m teleport → 93 builds in 2.3 s, 40 boundary crossings at 3 places → 0 builds/cancels/unloads; console: the 2 known warnings.
- [x] **P4.5 Terrain mesh and LOD.** Per-chunk geometry from worker data; LOD by ring; skirts; a shared material; frustum culling. **AC:** no visible seams or cracks (screenshots at LOD boundaries); build ≤1.5 ms per frame.
  - Done: `game/world/terrain-meshes.ts` (mesh per chunk, static matrix, data bounds incl. skirt, in-place LOD swap with disposal) + `terrain-material.ts` (temporary TSL: ground-weight colours from `LOOKS.ground`, rock by slope, per-object LOD tint via `onObjectUpdate`) in `WorldTerrain`; debug `__DS__.terrain.lodTint/wireframe` + Terrain panel folder. 3 unit tests. Browser (dev, both backends, held views at the terraces and on the relay slope): LOD rings 0/1/2 as planned, no cracks or seams in solid views, skirts visible only in wireframe; 100 fps, p95 10.6–10.9 ms, 37–48 calls, 70–90k visible tris (180–190k loaded), build max 0.2 ms. Screenshots in `test-results/p45-*.png` (not committed). The terrain ends sharply at the 320 m load edge until fog (P4.8/P7).
- [ ] **P4.6 Terrain colliders.** Rapier heightfield per inner-ring chunk (create and destroy with streaming); a player safety hold if the collider beneath them isn't ready. **AC:** a 10-minute walk with no fall-through (E2E path); collider counts stay bounded.
- [ ] **P4.7 Terrain material.** TSL splatting by slope, height, noise and authored masks (road shoulders, POI pads, river banks); triplanar on steep rock; detail normals; a distance-based detail fade; a wetness uniform hook. **AC:** screenshots at dusk and night (temporary lights), both renderers.
- [ ] **P4.8 World bounds.** Soft (fog density ramp and radio static near the edge, from P9) plus hard (a collider ring, steep terrain); out-of-bounds recovery teleport. **AC:** the player can't leave the playable area.
- [ ] **P4.9 Perf route and close.** E2E `perf-route` v1: fly or walk the highway → bazaar → ridge, recording frame times and streaming ms into `test-results/perf.json`; compare with PRD budgets. Close. **AC:** p95 within budget at High on Dev; tag `phase-04-done`.

**Exit demo:** walk from the highway junction into the valley; terrain streams seamlessly with no hitches; the debug grid shows chunk states.
**Docs to update:** ARCHITECTURE §10 (actual numbers), GDD §6.1 if the layout shifted, PERF notes in PROGRESS.

## Active Subagents
| Brief | Task | Mode | Branch / worktree | Status / last step |
|---|---|---|---|---|
| — | — | — | — | — |

## Environment
Verified by P0.1 on 2026-10-24:
| Tool | Version / status |
|---|---|
| Machine | Apple M4 Pro, macOS 27.0.1 (26A434) |
| Node | 26.8.2 (`.nvmrc` → 26) |
| pnpm | 11.21.0 |
| git | 2.54.0 (Apple Git-157); user/email set; `init.defaultBranch=main` |
| gh | 2.98.0; logged in as `arunishrajput`; scopes `repo`, `workflow`, `gist`, `read:org` |
| ffmpeg | 9.0.1 |
| toktx / ktx (KTX-Software) | v4.4.2 / v4.4.2 at `/usr/local/bin`, installed by the owner from the official signed + notarized `.pkg` (M0.2; Homebrew no longer has a `ktx-software` formula or cask) |
| Blender (optional) | 5.2.3 LTS at `/Applications/Blender.app` (Homebrew cask; not on PATH, use the app path) |
| python3 | 3.14.7 |
| Homebrew | 7.0.10 |
| jq | `/usr/bin/jq` (system) |
| Chrome WebGPU | owner reports chrome://gpu → WebGPU "Hardware accelerated" (M0.1) |
| Playwright MCP | connected |

## Decisions This Phase
_(Link ADRs or note small decisions here; move durable ones to `docs/adr/`.)_
- The terrain recipe is generic engine code (`engine/procgen/terrain.ts`) driven by a plain-data spec; `game/world` maps the Kalaghat layout to it and the main thread posts the spec to workers (workers can't import `game`). ADR at phase close.
- Roads and rivers are features of the height function (carved, graded), so a road mesh (P5) only needs the compiled centerline heights; the river runs last so bridges span it.
- Workers may import `engine/streaming/worker-host` at runtime (ARCHITECTURE §4, `check-layers.ts`): the worker half of the pool protocol is generic engine code, and keeping it in `engine` lets unit tests run pool → host → chunk generation in-process.

## Known Issues / Tech Debt
- Debug panel (since P1): leva shows each control's value from when its folder registered; values changed elsewhere (`__DS__`, the game, e.g. the Flashlight `on` toggle after pressing F) aren't reflected until the folder re-registers. Harmless for tuning; fix with a periodic `get()` refresh in `DebugPanel.tsx` if it gets in the way.
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.
- Debug panel: the Viewer folder (P3.8) shows the same stale values when `__DS__.viewer` changes focus/environment/orbit (same leva limitation as above).
- ambientCG's API refused connections all through P3 (`ECONNREFUSED` from two networks). The fetcher supports it (tested against the documented v2 shape only); retry live before relying on it.
- three r186: a linear `magFilter` on an RGBA16F KTX2 `DataTexture` makes PMREM's equirect pass output red-only environment lighting (both backends). Worked around (ADR-0012, `displayCopy`); recheck when three updates, and consider reporting it upstream.
- Big pushes (the ~20 MB KTX2 batch) failed over HTTP/2 (`HTTP 408`, `curl 55`); this clone has `git config http.version HTTP/1.1` (+ `http.postBuffer` 150 MB), which isn't committed. Reapply on a fresh clone if a push with assets fails.
- UASTC normal maps dominate texture downloads (~1.3 MB per 1K set). Fine for the 60 MB initial budget now (world-core 18.9 MB); revisit with `pbr-512` / ETC1S normals for minor surfaces in P18 (ADR-0012).
- A Vite dev server from an earlier session was still listening on port 5173 during P3 (started 2026-10-24 22:34); P3 used 5174. Harmless, but `pnpm dev` without `--port` will pick another port while it runs.

## Session Log (newest first)
### 2026-10-25: Phase 3, Asset pipeline & procedural toolkit (complete, tag `phase-03-done`)
- **Shipped:** **Asset pipeline** (`scripts/assets/`): zod manifest with a source → type/license matrix and `pnpm assets:validate`; `pnpm assets:fetch` (Poly Haven API, ambientCG v2, direct files/zips, manual entries, Blender generators) with a committed lock of sha256s, so a re-run is a no-op without network; `pnpm assets:build` (sharp + `ktx create`: ETC1S albedo/ORM, UASTC + zstd normals; gltf-transform + meshopt models with single-file `LOD0…n` chains; RGBA16F + zstd HDRIs; two-pass loudnorm audio with an Opus/AAC switch for P9) writing `public/assets/**`, `src/generated/assets.ts` and `public/credits.json`, with a cache, stale-output cleanup, a size report and budget checks. **Runtime** `engine/assets` (registry, GLTF+meshopt+KTX2 loaders, ref-counted cache with a 10 s grace and aborts, byte-weighted preload groups) and `game/assets` (provider in the Canvas, `useModel`/`useTextureSet`). **Procgen** `engine/procgen` (sfc32 RNG with label forks, seeded simplex/fbm/ridged/warp, Poisson disk, transferable geometry builders with world-scale UVs, LOD selection). **TSL node library** (`texture-set`, triplanar colour + whiteout normals, grime/rust/peeling paint/moss, wetness, Bayer dither). **First batch:** 14 Poly Haven texture sets, 2 night HDRIs, the oil drum and a Blender-generated electric pole (`scripts/blender/run.sh`). **Levels:** `?level=assets` (gallery + viewer: HDRI environment, debug turntable orbit, credits in the overlay) and `?level=materials` (seven balls).
- **Discoveries:** ambientCG was down all session. three r186's KTX2Loader ships its own transcoder through `new URL(…, import.meta.url)` (no `public/basis/` needed). KTX2 encodes are bit-exact; RDO barely helps noisy normal maps. Flat-shaded props can't be simplified (every edge is a seam). Blender 5.2 deprecates `Material.use_nodes`. A linear `magFilter` on an RGBA16F DataTexture breaks PMREM (red-only lighting). Swapping R3F's default camera re-ran every effect that read it (player respawn): cameras are now pinned at mount. Two P2 specs only passed by timing luck under heavier parallel load (a ray cast before the first physics step; a "mash" whose presses drifted out of the 1 s shake window); they now wait on sim state and tap inside the page. HTTP/2 pushes of ~20 MB failed; HTTP/1.1 works.
- **Verified:** `pnpm check` ✔ (typecheck, Biome, layers, 332 unit tests in 41 files) · `pnpm test:e2e` ✔ 34/34 twice (webgl + webgpu) · `pnpm build` ✔ · `pnpm assets:fetch` twice (second run no-op) · `pnpm assets:build --force` byte-identical to the committed outputs (17 entries, 44 files) · exit demo on the production build with `?debug`, Playwright MCP, **WebGPU ✔ / WebGL ✔**: seven material balls; the asset viewer with all 15 exhibits, a night HDRI and the turntable; console: only the 2 known library warnings · CI: the P3.8 viewer commit's run failed (its new HDRI spec polled 5 s; the software-GL runner needs longer); the close commit (30 s poll, plus the collider and torch spec fixes) is green.
- **Perf (M4 Pro, 1280×800, auto tier, 100 Hz display):** material balls 100 fps, p95 10.7 / 11.0 ms, GPU 2.4 / 1.8 ms (WebGPU / WebGL), 22 calls; asset viewer 100 fps, p95 10.8 / 10.7 ms, 29–34 calls, ~59 MB estimated texture memory for 15 exhibits. **Assets:** total 23.3 MB, world-core 18.9 MB (budget 60 MB), ~55 MB GPU (Low budget 256 MB). **Bundle:** entry 103 KB gzip, game chunk 1.36 MB gzip (+50 KB: loaders, procgen, TSL nodes), Basis transcoder 249 KB gzip (lazy).
- **Docs:** ADR-0012 (pipeline implementation); ASSETS §1 (fetch lock, build, Blender), §2 (sources used), §3 (manifest fields), §4.1 (what the build does, measurements); ARCHITECTURE §3, §9.1 (node library), §10.3 (procgen), §10.6 (showcase levels), §18 (runtime assets, HDRIs, viewer, default-camera rule); CLAUDE.md (asset commands, `?level` values); MANUAL_SETUP M0.3 (Blender now used).
- **Follow-ups:** retry ambientCG; texture memory and normal-map sizes in P18; the HDRI PMREM bug upstream; the leva stale-value issue (now also the Viewer folder); audio container decision in P9 (the build already switches formats); a `procedural` builder when the first baked procedural texture is needed.
- **Next session starts at:** Phase 4, P4.1.
### 2026-10-24/25: Phase 2, Player controller (complete, tag `phase-02-done`)
- **Shipped:** **engine/input** (keyboard, mouse under pointer lock, one gamepad; actions with default bindings and per-action overrides in settings, live rebinding; `__DS__.input` injection). **Greybox level** as data (`?level=greybox`, the default until P4): ramps, two stair sets, ledges, a low tunnel, a dark room, a heightfield patch, surface patches; one merged mesh per surface with a TSL grid; colliders built straight on the Rapier world; collision groups. **Player** on Rapier's KCC (walk/sprint/crouch/jump, coyote + buffer, autostep, slopes, our own ground snap; ADR-0011), stamina and exhaustion, noise pulses by surface, a camera rig (alpha interpolation, head-bob locked to the stride, landing spring, lean with a collision check, sprint FOV kick, Reduce Motion), footsteps on alternating feet, a **flashlight** (TSL cookie through `light.colorNode`, spring lag and sway, battery, low-cell flicker incl. a photosensitive variant, shake-to-recover, focus beam) and a 10 Hz `playerStats` store with a `?debug` HUD. E2E: `physics`, `player` and `movement` specs.
- **Discoveries:** Rapier 0.19.2's KCC pops and loses distance on flat ground with any downward move, and stalls on stairs if every wall contact clips the velocity (ADR-0011, ARCHITECTURE §12). three r186 `SpotLightNode` applies `light.colorNode` as a cookie on both backends, but it must be a TSL `Fn` (the lights cache key calls `getCacheKey()`). Changing the scene's light set recompiles every lit material, so the torch stays in the scene at intensity 0 when off. Browsers keep Ctrl+W/D/S under pointer lock, so no binding uses Ctrl. A lean pivot at the hips moves the eye only 14 cm at 12°, less than the capsule radius, so it pivots near the feet. Load-time shader compiles on software GL broke the perf spec's p95 under parallel load; it now measures after `__DS__.perfReset()`.
- **Verified:** `pnpm check` ✔ (typecheck, Biome, layers, 234 unit tests in 30 files, including headless tests on the real KCC) · `pnpm test:e2e` ✔ 28/28 (webgl + webgpu) · `pnpm build` ✔ · exit demo on the production build with `?debug`, Playwright MCP, **WebGPU ✔ / WebGL ✔**: walk 1.6 m/s, sprint 5.2 m/s (FOV 79°, stamina 100 → 79 in 1.5 s), jump and land, crouch into the tunnel, can't stand mid-tunnel, stands after it; torch in the dark room (cookie, ring, scratches) on both; console: only the 2 known library warnings.
- **Perf (M4 Pro, 1280×800, High, 100 Hz display, torch on in the dark room):** 100 fps, p95 11.7 ms WebGPU / 11.4 ms WebGL; CPU 0.84 / 0.67 ms per frame with profiling on (post 0.63 / 0.47 ms, controller 0.13–0.16 ms); GPU 2.9 / 1.7 ms; 29 draw calls, 4.1k tris. **Bundle:** entry 103 KB gzip, game chunk 1.31 MB gzip (lazy), leva 70 KB (`?debug` only).
- **Docs:** ADR-0011 (and a refinement note on ADR-0002); ARCHITECTURE §10.6, §12, §13, §19 kept current per task (stale planned-player bullet removed, crouch/sprint defaults added); GDD §7.2 (torch spill), §7.3/§7.9 (bindings), §11 (photosensitive flicker); CLAUDE.md (`?level` acts); BUILD_PLAN P12.6 (raw mouse input option deferred from P2.1).
- **Follow-ups:** leva panel doesn't reflect values changed elsewhere (Known Issues); the 2 library warnings; raw mouse input option in P12.6; footstep audio in P9; hiding and the diegetic HUD in P11.
- **CI after the tag:** CI had been red since P2.1 unnoticed (each later push cancelled the run before it). CI draws with SwiftShader: 3.6 fps at P2.6, so the simulation ran at ~0.24× real time and the player specs timed out; after P2.7 the auto tier (Medium, torch shadows) fell to ~0.4 fps and every drawing spec timed out. Fixed after tagging (the tag isn't moved; pushed tags aren't rewritten): CI pins `?quality=low` in `openGame`, and gameplay specs stop drawing there (`__DS__.post.draw(false)` via `simulateOnlyOnCI(page)`). Even Low draws ~2 fps there (the torch's spot + cookie shading costs per pixel in software), so CI also gets a 60 s test timeout and the perf sanity spec CI-only ceilings (mean 1.5 s, p95 3 s): it tells a slow loop from a stalled one; budgets wait for P8's GPU perf route. Follow-up for P8's benchmark: the heuristic gives a software-GL browser (no WebGPU) Medium; it should be Low. **Lesson:** check `gh run list` after each push, not just at phase close.
- **Next session starts at:** Phase 3, P3.1.
### 2026-10-24: Phase 1, Engine core (complete, tag `phase-01-done`)
- **Shipped:** `src/` layers populated. **engine/core:** zod URL flags, namespaced ring-buffer log, typed event bus, the Scheduler (8 phases, ordering, tickHz throttling with stagger, 60 Hz fixed step with 4-substep cap, pause, error isolation, profiling) and its R3F driver. **engine/render:** capability probe, backend selection (flag > setting > auto), renderer factory with device-loss recreate, quality tiers (PRD §6.1 presets, heuristic, live switching via the Canvas `dpr`), the TSL post pipeline (hdr → AgX + exposure → sRGB → ldr; grain, vignette; ADR-0010), shader warm-up. **engine/debug:** `__DS__` registry (ready, version, renderer, perf, state providers, quality, post, crash), frame stats, `?debug` overlay with stats-gl (incl. GPU time), leva panel bridge in its own root. **game:** settings store (lenient zod, localStorage), flow state machine, loading steps, GameRoot (lazy chunk), demo scene. **app:** Root/App with boot warning (+ photosensitivity toggle), loading, click to begin + pointer lock, Esc pause, unsupported, device-lost and fatal screens.
- **Discoveries:** three r183+ renamed `PostProcessing` → `RenderPipeline`; `RenderPipeline` + `pass()` + `renderOutput()` work identically on WebGPU and WebGL2. R3F re-applies the Canvas `dpr` prop on every render, so it's the only way to set pixel ratio. Rapier `timeStep="vary"` + `paused` gives clean manual stepping. three's WebGPU backend ignores `destroyed` device losses. three only fills GPU timestamps after `resolveTimestampsAsync()`. Biome folder overrides replace (not merge) `noRestrictedImports` options. leva 0.10 clips folders under StrictMode. Headless Chromium grants pointer lock but synthetic Esc doesn't release it, which exposed a real bug (pausing without releasing the lock; fixed). Playwright wipes `test-results/` at start.
- **Verified:** `pnpm check` ✔ (typecheck, Biome, layers, 104 unit tests in 14 files) · `pnpm test:e2e` ✔ 12/12 (webgl + webgpu: smoke, boot → playing → pause → resume, 3 fatal paths, perf sanity) · `pnpm build` ✔ · exit demo on the production build with `?debug`, WebGPU ✔ / WebGL ✔ (screenshots, only the 2 known library warnings) · CI green.
- **Perf (M4 Pro, 1280×800, demo scene, High):** 60 fps (vsync), p95 18.1 ms WebGPU / 17.7 ms WebGL, CPU 1.26 / 0.78 ms per frame with profiling on (post render 0.9 / 0.6 ms), 6 draw calls. **Bundle:** entry 101 KB gzip (budget 1.2 MB; was 1.36 MB), game chunk 1.3 MB gzip, leva chunk 70 KB, stats-gl 9 KB (both `?debug` only).
- **Process notes:** P1.4's code and docs landed in two commits (a scripted doc edit failed after its commit step ran); scripted edits now run as their own step before committing. The Playwright MCP was unusable after a reconnect (Known Issues); runtime checks used Playwright scripts.
- **Follow-ups:** player/camera interpolation with `ctx.alpha` (P2.5); radio title screen and pause menu (P12); `?skipintro` and the remaining flags act in their phases; per-tier AA effects (P8); perf route E2E (P8); revisit "every uncaught error is fatal" in P18 polish.
- **Next session starts at:** Phase 2, P2.1.
### 2026-10-24: Owner request after Phase 0 close: ElevenLabs v4 for voices
- Owner chose **ElevenLabs Eleven v4** for the ~250 voice lines and provided an API key. The key is stored only in `.env.local` (gitignored, mode 600); `.env.example` documents the variable name.
- Verified with read-only API calls: `eleven_v4` exists (TTS, Hindi supported, 10k chars/request); the account is on the paid **Creator** tier (131k chars/month, ~97k left this cycle, resets 2026-11-04).
- Recorded as **ADR-0009** (pipeline, casting-as-data, secret handling, licensing, quota). Updated BUILD_PLAN P15.8 (+ Read first), MANUAL_SETUP M15.1, PRD, ASSETS §2 and CLAUDE.md (secrets rule). No phase scope change before P15.
- **Next session starts at:** Phase 1, P1.1 (unchanged).
### 2026-10-24: Phase 0, Pre-project setup (complete, tag `phase-00-done`)
- **Shipped:** private repo https://github.com/arunishrajput/dead-signal; hand-written Vite 8 + React 19 + TS 7 scaffold, all deps pinned exact (three 0.186.1, R3F 9.8.2, drei 10.7.9, rapier 2.2.0…); Biome 2.6.2 with CONVENTIONS rules; `scripts/check-layers.ts` enforcing ARCHITECTURE §4; Vitest + Playwright (`webgl` CI project, `webgpu` local project); throwaway TSL/Rapier proof scene on both backends; GitHub Actions CI.
- **Discoveries:** pnpm 11 ignores non-auth `.npmrc` keys and enforces a 1-day `minimumReleaseAge` (so Biome is pinned at 2.6.2, not the same-day 2.6.3); Homebrew has no KTX-Software any more (owner installed the official .pkg); the planned `three`→`three/webgpu` alias breaks three-stdlib, and both three builds share `three.core.js`, so the alias was dropped (ADR-0008, +85 KB gzip); Playwright's headless shell has no WebGPU adapter on macOS, but `channel: 'chromium'` (new headless) does.
- **Verified:** `pnpm check` ✔ (typecheck app/node/e2e, Biome, layers, 12 unit tests) · `pnpm test:e2e` ✔ webgl + webgpu · `pnpm build` ✔ · Playwright MCP exit demo on `pnpm dev`: WebGPU ✔ / WebGL2 ✔, 0 console errors · CI green (55 s).
- **Perf:** not a perf phase. Bundle is a single 4.1 MB chunk (1.36 MB gzip), already over the 1.2 MB initial-JS budget until P1 code-splits (Known Issues).
- **Follow-ups:** library warnings (R3F `THREE.Clock`, rapier init params); code-split in P1.9; the proof scene's hard-coded label text is throwaway (strings table comes later).
- **Next session starts at:** Phase 1, P1.1.
### 2026-10-24: Planning session (before Phase 0)
- Wrote CLAUDE.md, PROGRESS.md, README.md, docs (PRD, GDD, ARCHITECTURE, BUILD_PLAN, SESSION_PROTOCOL, CONVENTIONS, ASSETS, MANUAL_SETUP), ADRs 0001–0006, the `.claude` config (settings + SessionStart hook, `next-phase` and `checkpoint` skills, `task-worker` agent, brief template) and `scripts/claude/session-context.sh`.
- No git repository yet, by design: Phase 0 initializes it and commits these files.
- **Stopped at:** docs complete. **Next:** owner runs `/clear`, then says "Start the next phase".
