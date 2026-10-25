# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 3 (Asset pipeline & procedural toolkit)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P3.8 (asset viewer and close)
- **Next action:** P3.8 close: full verification (check, e2e both projects, build, exit demo on both renderers), docs (ASSETS presets/sources, ARCHITECTURE §18), session log, tag `phase-03-done`.
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-25, Phase 3 started

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | complete | `phase-01-done` |
| 2 | Player controller | complete | `phase-02-done` |
| 3 | Asset pipeline & procedural toolkit | in_progress | — |
| 4 | Terrain & chunk streaming | not_started | — |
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

Phase 3, Asset pipeline & procedural toolkit. Read first: ASSETS.md, ARCHITECTURE §18, ADR-0004.
**Delegation plan:** none. The scripts (P3.2/P3.3) and the runtime system (P3.4) share the manifest and output contracts, and P3.5 is one engine module plus its node library, so the orchestrator does them in order. P3.5 is split into procgen (a) and TSL nodes + material balls (b).

- [x] **P3.1 Manifest schema.** `assets/manifest.json` + `scripts/assets/schema.ts` (zod): id, type, source (polyhaven | ambientcg | kenney | quaternius | url | manual | procedural | blender), source id or URL, license, author, attribution, processing preset, group, outputs. **AC:** validation script; tests for the schema.
  - Done: `scripts/assets/{schema,presets,validate}.ts`; source → type/license matrix, id prefix per type, preset per type, source-specific required fields, duplicate ids; `pnpm assets:validate` also checks Blender scripts and MANUAL_SETUP sections exist; 16 tests incl. the committed manifest.
- [x] **P3.2 Fetch script.** `pnpm assets:fetch [--only id]`: idempotent downloads into `assets-src/` with checksums and polite rate limiting; Poly Haven API, ambientCG API, direct zips; `manual` entries check `assets-src/manual/...` and print MANUAL_SETUP instructions if missing. **AC:** fetching a sample texture and model works twice (the second run is a no-op).
  - Done: `scripts/assets/{fetch,providers,http,paths}.ts` + `assets/fetch.lock.json`; Poly Haven (textures, HDRIs, glTF + includes), ambientCG v2 zips, direct files/zips (member lists), manual checks printing the MANUAL_SETUP section; md5 + sha256, path-escape guard. Live: `tex/forest-floor-01` + `mdl/oil-drum-01` fetched (7.3 MB, 9.8 s), second run 0.26 s with no requests. 17 tests (fake HTTP: no-op second run, corruption/force/key change, md5 mismatch, zip members, manual). **ambientCG's server refused connections all session** (`ECONNREFUSED`, from two networks), so its planner is tested only against the documented v2 shape; retry live before close.
- [x] **P3.3 Build script.** `pnpm assets:build`: glTF via gltf-transform (dedup, prune, weld, resample, simplify-LOD presets, meshopt, KTX2 via toktx: UASTC for normals/hero, ETC1S for albedo/ORM), textures → KTX2 with mipmaps, audio → the target format via ffmpeg with loudness normalization (format decided in P9; preset switch now), HDRI → PMREM-friendly KTX2/EXR at reduced size. Outputs to `public/assets/**`, `src/generated/assets.ts` (typed IDs), `public/credits.json`. **AC:** deterministic rebuild; size report printed; ASSETS.md budgets checked (warn or fail).
  - Done: `scripts/assets/{build,build-texture,build-model,build-media,budgets,outputs,tools}.ts`. Textures (sharp resize/ORM pack → `ktx create`: ETC1S albedo/ORM, UASTC+zstd normals), models (gltf-transform + LOD chain as sibling `LOD0…n` nodes sharing materials + KTX2 + meshopt), HDRIs (EXR → RGBA16F KTX2 + zstd), audio (two-pass loudnorm, Opus/WebM ↔ AAC/m4a switch); `src/generated/assets.ts`, `public/credits.json`, `public/basis/`; cache, stale-output cleanup, size report, budgets (tris per LOD/category, bones, 50 MB file, 400 MB total, 60 MB initial; texture memory warns past Low). `--force` twice → byte-identical outputs; samples build in 3.1 s. Audio checked on a test tone (−18.1 LUFS, both formats deterministic); `prop-lod` on the drum: 1473/736/716 tris, +22 KB. 19 tests. Uses `ktx create` (toktx's successor in KTX-Software 4.4).
- [x] **P3.4 Runtime asset system.** `engine/assets`: registry, loaders (GLTF + meshopt + KTX2 with `detectSupport`), preload groups with progress, ref-counted cache with deferred disposal. **AC:** unit tests for ref-counting and group progress; a KTX2 texture and a meshopt glb render on both renderers.
  - Done: `engine/assets` (registry over the generated table, three loaders with `detectSupport`, ref-counted cache with 10 s grace, abort of unheld loads, typed acquire, byte-weighted `preloadGroup`), `engine/render/tsl/texture-set.ts` (ORM split, tiling + KTX2 flip in nodes), `game/assets` (`AssetProvider` in the Canvas, `useModel`/`useTextureSet`), `?level=assets` (`showcase: 'assets'`, `AssetGallery`). 17 unit tests; E2E `assets.spec` (prod test build, both backends); Playwright MCP: drum + forest-floor panel on WebGPU ✔ / WebGL ✔, 120 fps, 10 calls, 0 errors (2 known warnings). Found: three r186's KTX2Loader references its transcoder via `new URL(…, import.meta.url)`, so Vite ships it hashed; the P3.3 `public/basis/` copy was removed.
- [x] **P3.5a Procgen.** `engine/procgen`: seeded RNG (sfc32 or xoshiro128**), noise wrappers (simplex 2D/3D, fbm, ridged, domain warp), Poisson-disk sampling, geometry helpers (UV boxes, cylinders, extrude, merge, bevel-lite), LOD helper. **AC:** determinism tests (same seed, same output).
  - Done: `engine/procgen/{rng,noise,poisson,geometry,buffer-geometry,lod}.ts` + barrel: sfc32 with label forks, seeded simplex 2D/3D, fbm/ridged/warp, Bridson Poisson with a mask, `uvBox`/`chamferBox`/`cylinder`/`extrude`/merge/transform as transferable `GeometryData` with world-scale UVs, `selectLod` with hysteresis + `createLod`. 24 tests: determinism per seed, ranges, uniformity, fork independence, Poisson spacing/coverage/mask, closed outward meshes by signed volume (box 24 m³, chamfer box exact, L-prism 15 m³ either winding), LOD bands and hysteresis. ARCHITECTURE §10.3.
- [x] **P3.5b TSL node library.** `engine/render/tsl/`: triplanar, grime, rust, peeling paint, moss, wetness darkening, dither fade. **AC:** a material-ball demo page shows each node on both renderers.
  - Done: `engine/render/tsl/{triplanar,weathering,wetness,dither}.ts` (triplanar colour + whiteout normals, grime/rust/peeling paint/moss over world-space MaterialX noise, porous wetness after Lagarde, Bayer dither `maskNode`), `content/world/looks.ts` (GDD §13 colours), `?level=materials` (`MaterialBalls`, 7 balls; wetness and dither animate). Playwright MCP: all 7 on WebGPU ✔ / WebGL ✔, GPU 2.6 / 1.9 ms at 1280×800 (asset viewer 2.0 ms), 0 errors; E2E `assets.spec` covers both levels on both backends. Fixed on the way: `ColliderDebug`'s empty hidden geometry made WebGL warn when the warm-up compile included it (debug-only race); it now starts with a placeholder segment.
- [x] **P3.6 First asset batch.** Terrain (grass, forest floor, mud, gravel, rock), road asphalt, plaster/limewash, brick, slate, rusted tin, wood planks, bark; 1–2 night HDRIs for reference; the ledger is complete. **AC:** budgets met; credits.json lists every entry.
  - Done (Poly Haven, CC0, chosen from a thumbnail contact sheet for a monsoon hill town): terrain `grass` (leafy_grass), `forest-floor`, `mud` (mud_forest), `gravel` (stony_dirt_path), `rock` (mossy_rock); `asphalt` (road_damaged); `limewash-blue` (blue_plaster_weathered), `plaster-white` (white_rough_plaster); `brick` (red_brick_plaster_patch_02); `slate` (grey_roof_tiles_02); `tin-rusted` (worn_corrugated_iron); `planks` (weathered_planks); `bark-pine` (pine_bark); HDRIs `moonlit-road` (narrow_moonlit_road), `satara-night` (satara_night_no_lamps), both `dev`. Build 19.5 s; `--force` twice byte-identical (44 files); world-core 18.9 MB download, ~55 MB GPU (Low budget 256 MB); total 23.3 MB; credits.json 16/16. Viewer: all 13 sets + drum render (WebGPU). Fixed: Poly Haven HDRI listings carry a flat `tonemapped` entry; the planner now parses only the maps it reads. E2E asset spec now expects every registry model/texture.
- [x] **P3.7 Blender headless harness.** Blender 5.2.3 is installed (M0.3): `scripts/blender/run.sh <script.py> <out.glb>` + a sample parametric prop (electric pole with insulators) through the pipeline. **AC:** a sample glb in the pipeline.
  - Done: `scripts/blender/run.sh` (factory startup, Python errors fail, `--version`, `$BLENDER` → app → PATH) and `electric-pole.py` (parametric PCC pole, crossarm, braces, 3 + 1 pin insulators); fetch generates `source: blender` entries keyed by script hash + args + Blender version (byte-identical across runs on Blender 5.2.3), schema `args`; `mdl/electric-pole-01` 592 tris, 10 KB, `prop` (a `prop-lod` chain can't simplify flat-shaded seams: 592/592/592). Viewer: WebGPU ✔ / WebGL ✔ (first render showed the braces hanging upside down; fixed by deriving the tilt from the attachment points). 3 tests (fake runner: no-op re-run, regenerate on script/args change, missing Blender).
- [~] **P3.8 Asset viewer and close.** `?level=assets`: browse assets on both renderers (orbit camera in debug only). Close. **AC:** tag `phase-03-done`.
  - Viewer done: `AssetViewer` (HDRI environment + background, debug turntable orbit as the default camera, Viewer folder, `__DS__.viewer`, overlay line with credits), `gallery-layout.ts` (+2 tests), E2E `lights the yard with an HDRI and orbits an exhibit` (both backends). Found and fixed on the way: (1) Player/FlashlightRig/Warmup followed R3F's default camera, so the orbit swap respawned the player and moved its rig onto the orbit camera; they now pin the camera they mounted with. (2) Linear filtering on the RGBA16F HDRI fixed the blocky background but turned PMREM lighting red-only (both backends, three r186, isolated to `magFilter`); the environment keeps the loaded texture and the background gets a bilinear `displayCopy`. Remaining: phase close.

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
- Debug panel (since P1): leva shows each control's value from when its folder registered; values changed elsewhere (`__DS__`, the game, e.g. the Flashlight `on` toggle after pressing F) aren't reflected until the folder re-registers. Harmless for tuning; fix with a periodic `get()` refresh in `DebugPanel.tsx` if it gets in the way.
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.

## Session Log (newest first)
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
