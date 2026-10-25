# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 5 (Roads, vegetation & scatter)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P5.1 (road network)
- **Next action:** P5.1: per-chunk road ribbons from the compiled centerlines (`terrain.roads`), the TSL asphalt material, milestones and kerbs.
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-25, Phase 5 started

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | complete | `phase-01-done` |
| 2 | Player controller | complete | `phase-02-done` |
| 3 | Asset pipeline & procedural toolkit | complete | `phase-03-done` |
| 4 | Terrain & chunk streaming | complete | `phase-04-done` |
| 5 | Roads, vegetation & scatter | in_progress | — |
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

**Phase 5: Roads, vegetation & scatter.** Goal: the valley looks like a monsoon forest with an old highway (BUILD_PLAN P5). Order changed: the wind system (P5.6) comes before the trees, because trees and grass both sway with it.
- [ ] **P5.1 Road network.** Spline roads from the layout (the compiled centripetal Catmull-Rom centerlines, `terrain.roads`), per-chunk road meshes (width, camber, shoulders, edge breakup), a TSL asphalt material (cracks, potholes, patching, puddle mask), milestones and kerbs. **AC:** roads sit perfectly on the carved terrain; screenshots; draw calls counted.
- [ ] **P5.2 Scatter system.** Deterministic per-chunk placement (Poisson + biome rules + masks + exclusions) into instance buffers per asset type, generated in the chunk workers. **AC:** determinism tests; density follows biome rules.
- [ ] **P5.6 Wind system** (moved up). A global wind uniform (direction, strength, gust noise) shared by vegetation (later rain and audio); content-driven. **AC:** a visible gust wave moves across the trees (checked again in P5.3).
- [ ] **P5.3 Trees.** Deodar, pine and oak, procedural (Poly Haven's scanned trees are 2–17 M triangles, far past the 8k budget): LOD0/LOD1 meshes plus impostors for far rings, instanced per type, capsule colliders (inner ring, pooled), TSL wind sway, dithered LOD transitions. **AC:** a forest at High within budget; no LOD pop visible at walking speed.
- [ ] **P5.4 Undergrowth and rocks.** Ferns, bushes, rocks (colliders on large ones), fallen logs, roots (Poly Haven CC0 scans, simplified to budget). **AC:** screenshots; budget.
- [ ] **P5.5 Grass.** GPU-instanced grass around the camera (a ring buffer independent of chunks), density from the splat, TSL wind plus player push, distance fade; reduced on WebGL. **AC:** grass radius per tier; ≤ 1 ms GPU at High (estimated by toggling).
- [ ] **P5.7 Roadside props.** Electric poles with sagging catenary wires, fictional shop and road signboards (procedural Devanagari/English textures), crash barriers, an abandoned truck and car (low poly), placed by rules along roads. **AC:** screenshots of the highway junction.
- [ ] **P5.8 Perf pass and close.** perf-route v2; fix the top hotspots. Close. **AC:** budgets met at all tiers; tag `phase-05-done`.

**Delegation:** none planned. BUILD_PLAN suggests P5.3 and P5.5 in parallel, but both share the vegetation renderer and the `WorldTerrain` wiring, and every task needs the one Playwright browser for visual tuning, so the orchestrator does them in sequence.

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
- (none yet)

## Known Issues / Tech Debt
- **Rapier 0.19.2 corrupts its state when colliders are removed during play** (P4.7): `physics.step` panics ("unreachable" or a stack overflow) a few steps after removals, about half the time under load. Terrain colliders are pooled and parked instead (ARCHITECTURE §12); level colliders are only removed on unmount. Anything that creates and destroys colliders during play (doors, props, creatures in P10–P14) must pool too until Rapier is upgraded; recheck with 0.19.3+ (pinned by @react-three/rapier 2.2.0).
- Terrain GPU cost (P4.7): the splat adds ~1.6 ms full-screen on the M4 Pro at 1281×862 (≈ several ms on the M1-class Target at 1080p, untested). P18: texture arrays with two layers per pixel, per-tier anisotropy, measure on Target-class hardware.
- **Perf-route stalls with tracing on** (P4.9): with Playwright's tracing on (its screencast), about one run in four dropped one ~95 ms frame outside the page's main thread (long-animation-frame entry: no blocking time, no scripts; 3 of 11 runs, both backends, streaming idle). `playwright.perf.config.ts` turns tracing off; 0 of 4 runs since. If it comes back, `longFrames` in perf.json says whether the page caused it; retrace with a Chrome GPU trace.
- The perf route runs on Dev only: CI's SwiftShader frame times mean nothing, so performance regressions surface only when `pnpm test:perf` is run (SESSION_PROTOCOL §6 now asks for it at every close that touched rendering, streaming or per-frame systems; P8 extends the route).
- A WebGPU warning "Draw with a vertex count of 0 is unusual" appeared twice (P4.7, `?debug` runs only); probably an empty debug geometry's first frame. Untraced.
- Debug panel (since P1): leva shows each control's value from when its folder registered; values changed elsewhere (`__DS__`, the game, e.g. the Flashlight `on` toggle after pressing F) aren't reflected until the folder re-registers. Harmless for tuning; fix with a periodic `get()` refresh in `DebugPanel.tsx` if it gets in the way.
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.
- Debug panel: the Viewer folder (P3.8) shows the same stale values when `__DS__.viewer` changes focus/environment/orbit (same leva limitation as above).
- ambientCG's API refused connections all through P3 (`ECONNREFUSED` from two networks). The fetcher supports it (tested against the documented v2 shape only); retry live before relying on it.
- three r186: a linear `magFilter` on an RGBA16F KTX2 `DataTexture` makes PMREM's equirect pass output red-only environment lighting (both backends). Worked around (ADR-0012, `displayCopy`); recheck when three updates, and consider reporting it upstream.
- Big pushes (the ~20 MB KTX2 batch) failed over HTTP/2 (`HTTP 408`, `curl 55`); this clone has `git config http.version HTTP/1.1` (+ `http.postBuffer` 150 MB), which isn't committed. Reapply on a fresh clone if a push with assets fails.
- UASTC normal maps dominate texture downloads (~1.3 MB per 1K set). Fine for the 60 MB initial budget now (world-core 18.9 MB); revisit with `pbr-512` / ETC1S normals for minor surfaces in P18 (ADR-0012).
- A Vite dev server from an earlier session was still listening on port 5173 during P3 (started 2026-10-24 22:34); P3 used 5174. Harmless, but `pnpm dev` without `--port` will pick another port while it runs.

## Session Log (newest first)
### 2026-10-25: Phase 4, Terrain & chunk streaming (complete, tag `phase-04-done`)
- **Shipped:** **World layout** (`content/world/layout.ts`, `WorldLayoutSchema`): 15 POIs at the GDD coordinates with pads, 6 roads, the Syahi Gad, 4 ridges, biome ground mixes, exclusions, spawn at the dhaba. **Terrain** (`engine/procgen/terrain.ts` + splines + segment grid): a generic height recipe from a plain-data spec (bowl, hills, rim mountains, calm zones, ridges, terraces, pads, grade-limited roads with slope-limited cuttings, river channels under the bridge) with 4 ground weights, 0.8 µs a sample, and `pnpm world:preview`. **Chunks** in a typed worker pool (LOD 64/32/16 cells, skirts, apron normals, Rapier-order collider heights), a generic **chunk streamer** (round rings, hysteresis, priority, loading/play budgets, cancellation; runs while paused) with a `?debug` chunk map, chunk **meshes** with LOD, pooled **heightfield colliders**, positional terrain surfaces and the player's **ground hold**. The **splat material** (height blending, UV-warp anti-tiling, biplanar rock, near/far variants, wetness hook; albedos flattened at build time). **World bounds** (distance and edge fog, walls, out-of-bounds recovery). The **perf recorder** (`__DS__.perfRecord`) and the **perf route** (`pnpm test:perf`). `?level=world` (now the default), `?spawn`, `?seed`.
- **Discoveries:** Rapier 0.19.2 corrupts its state when colliders are removed during play (bisected; colliders are pooled now). The visible tiling lattice was in the ground albedos, not the sampling. Anisotropy 8 → 2 was the biggest single GPU saving. three resets `renderer.info` at the start of each animation frame. On macOS the default Playwright headless shell draws WebGL with SwiftShader; new headless (`channel: 'chromium'`) uses the GPU. `performance.now()` is 0.1 ms coarse here. Playwright's trace screencast caused rare ~95 ms frame stalls in perf runs, and `performance.now()` frame times jitter ±1.5 ms around vsync (a late frame then an early one), which put p95 at 17.4–18.1 ms with no missed frames; the recorder now times frames from `document.timeline.currentTime` (vsync-aligned in headless Chromium) and the budget applies to paired frames. CI's SwiftShader draws the textured world at ~0.6 fps, which starved a 5 s poll (P4.7's CI run was red until P4.9). The asset cache threw on releases after `clear()` (a fatal-screen cascade); forgiven now.
- **Verified:** `pnpm check` ✔ (typecheck, Biome, layers, 439 unit tests in 55 files) · `pnpm test:e2e` ✔ 40/40 (webgl + webgpu) · `pnpm build` ✔ · `pnpm test:perf` ✔ 2/2 · exit demo on the production build with `?debug` and no `?level` (the world is the default), Playwright MCP, **WebGPU ✔ / WebGL ✔**: from the dhaba junction about 140 m down into the valley, p95 11.6 / 11.7 ms at 100 Hz, worst frame 13.5 / 37 ms, never held, 0 pending, the chunk map showing states and colliders; console: only the 2 known library warnings · CI: P4.7's run was red (the `playing` poll starved on SwiftShader) and so was P4.9's (the HDRI viewer spec past its 60 s timeout); both fixed, the fix commit's run (40188911959) is green.
- **Perf:** perf route (M4 Pro, High, 1920×1080, 60 Hz, 3.06 km at 15 m/s): every frame on the 60 Hz vsync on both backends (max 16.8 ms, paired p95 16.7 ms), the start on vsync on WebGPU and one missed vsync (33 ms) on WebGL, systems p95 0.4 ms, streaming p95 0.1 ms (max 1.3), ≤ 52 draw calls, ≤ 111k triangles, never held. Earlier: spawn area ready in 0.6–1.4 s; a 760 m teleport rebuilt 93 chunks in 2.3 s; worker LOD 0 7–11 ms a chunk; splat GPU +1.6 ms full-screen (1281×862). **Bundle:** entry 103 KB gzip, game chunk 1.38 MB gzip (+20 KB).
- **Docs:** ADR-0013 (terrain and streaming); ARCHITECTURE §4 (worker-host rule), §6 (streaming while paused, `phaseLastMs`), §8 (`player:out-of-bounds`), §9.1 (splat), §10.2/§10.3 (chunks, pool, streaming, meshes, bounds, measured numbers, terrain recipe, preview), §10.6, §12 (terrain colliders, pooling, ground hold), §18 (cache), §19 (perf recorder, perf route); GDD §6.1 (as built); ASSETS (`flatten`); CLAUDE.md (commands, `?level`/`?spawn`/`?seed`); SESSION_PROTOCOL §6 (perf route at closes).
- **Follow-ups:** recheck Rapier collider removal with 0.19.3+; terrain GPU cost on Target-class hardware and texture arrays (P18); the untraced "vertex count of 0" WebGPU warning; P5 builds road meshes from the compiled centerlines (`terrain.roads`).
- **Next session starts at:** Phase 5, P5.1.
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
