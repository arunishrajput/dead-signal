# DEAD SIGNAL: Build Plan

Phases are **scope-based, not time-based**: each one is sized to fit **one Claude Code session**, with subagents where noted. Phase sessions follow `docs/SESSION_PROTOCOL.md`. Task IDs (`PN.k`) are referenced in commits (`[PN.k]`) and in PROGRESS.md.

**How to read a phase**
- **Goal:** the outcome. **Depends on:** phases that must be `complete`. **Read first:** the only docs and sections to load.
- **Tasks:** `PN.k` with **AC** (acceptance criteria). Each task gets one commit. Tasks may be split (PN.ka/kb) during the session.
- **Subagents:** suggested delegation (optional). **Exit demo:** what must be shown working at phase close. **Docs to update:** required doc changes.
- Every task also meets the global Definition of Done (`CLAUDE.md`).

**Milestones:** M1 *Toolchain* (P0) · M2 *Walkable greybox* (P2) · M3 *Atmospheric walk* (P8) · M4 *Living town* (P12) · M5 *Fear* (P14) · M6 *Story skeleton* (P15) · M7 *Content complete* (P17) · M8 *1.0* (P19)

```
P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8 ─┬→ P9 ─┐
                                             └→ P10 ┴→ P11 → P12 → P13 → P14 → P15 → P16 → P17 → P18 → P19
```

---

## Phase 0: Pre-project setup
**Goal:** A working, verified toolchain and repo: git, a private GitHub repo, a Vite + React + TS scaffold with pinned dependencies, lint/test/e2e tooling, CI, and a toolchain-proof scene running on WebGPU and WebGL. Any manual steps the owner must do are documented step by step.
**Depends on:** none. **Read first:** `CLAUDE.md`, `docs/SESSION_PROTOCOL.md` §0–4, `docs/ARCHITECTURE.md` §2–3, `docs/MANUAL_SETUP.md` § Phase 0, ADR-0001, ADR-0006.

- [ ] **P0.1 Toolchain verification.** Check: `node -v` (≥ 22; record it), `pnpm -v`, `git --version`, `git config user.name/email`, `gh auth status` (needs repo + workflow scopes), `ffmpeg -version`, `toktx --version`, `blender --version` (optional), `python3`. Ask the owner to confirm WebGPU in Chrome (`chrome://gpu`, MANUAL_SETUP M0.1). Missing `toktx`: ask permission and run `brew install ktx-software` (or leave M0.2 to the owner). **AC:** PROGRESS → Environment lists every tool with its version or status; any gaps are listed under Waiting on user with MANUAL_SETUP links.
- [ ] **P0.2 Git init and hygiene.** `git init -b main`. Add `.gitignore` (node_modules, dist, coverage, playwright-report, test-results, `assets-src/`, `.claude/settings.local.json`, `.claude/worktrees/`, `.DS_Store`, `*.log`, `.env*`, `.vite/`), `.gitattributes` (`* text=auto eol=lf`, binary types: glb ktx2 png jpg webp ogg webm m4a mp3 wav exr hdr woff2), `.editorconfig`, `.nvmrc` (current Node major). The first commit contains all planning docs and the `.claude` config: `chore: project docs and Claude Code workflow [P0.2]`. **AC:** `git log` shows the initial commit; `git status` is clean.
- [ ] **P0.3 GitHub repo.** Check the name is free (`gh repo view arunishrajput/dead-signal`). Create it with `gh repo create arunishrajput/dead-signal --private --source=. --remote=origin --push` (confirm with the owner first; if the name is taken, ask). **AC:** `git push` works; `gh repo view` shows the repo is private with default branch `main`.
- [ ] **P0.4 Scaffold and dependency pinning.** Hand-write (don't use a template generator) `package.json` (private, `"type": "module"`, `packageManager: "pnpm@<ver>"`, `engines.node`), `.npmrc` (`save-exact=true`; *as built: `pnpm-workspace.yaml`, since pnpm 11 ignores it*), `vite.config.ts` (react plugin, the `three` exact-alias to `three/webgpu` (*dropped in P0.7, ADR-0008*), path aliases, worker format es), `tsconfig.json` (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`, `verbatimModuleSyntax`, `moduleResolution: bundler`, paths), `index.html`, `src/main.tsx`, `src/app/App.tsx`. Resolve the latest stable versions (`pnpm view <pkg> version` plus peer ranges) for react, react-dom, three, @types/three, @react-three/fiber, @react-three/drei, @react-three/rapier, zustand, zod, idb-keyval, simplex-noise, stats-gl, leva, and dev deps; check the peer ranges agree (R3F ↔ React; drei/rapier ↔ R3F/three). **AC:** `pnpm install` is clean with no peer warnings left unexplained; `pnpm dev` serves a page; the versions are recorded in ARCHITECTURE §2 and ADR-0006.
- [ ] **P0.5 Quality tooling.** Biome (`biome.json`: formatter + recommended linter, ignore generated/dist), scripts: `dev`, `build`, `preview`, `typecheck`, `lint`, `format`, `test`, `test:watch`, `test:e2e`, `check` (typecheck + lint + layers + test), plus a stub `scripts/check-layers.ts` that already enforces the §4 rules over `src/`. **TypeScript 7 check:** if `tsc` from TS 7 handles the project and Vite/Vitest types, keep it; otherwise pin the latest TS 6.x and note why in ADR-0006. **AC:** `pnpm check` passes on the scaffold; a deliberate layer violation makes it fail (then remove the violation).
- [ ] **P0.6 Test harness.** `vitest.config.ts` (node env by default; jsdom/happy-dom only for UI tests later), one sample unit test. `playwright.config.ts` with a `webServer` (build + preview on a fixed port) and projects **`webgl`** (Chromium, `?renderer=webgl`, CI-safe) and **`webgpu`** (local only; Chromium with WebGPU flags or Chrome channel; skipped in CI if no adapter). `tests/e2e/smoke.spec.ts`: page loads, canvas is visible, `document.body.dataset.ready === 'true'` (a placeholder for `__DS__.ready`), zero console errors. Run `pnpm exec playwright install chromium`. **AC:** `pnpm test` and `pnpm test:e2e --project=webgl` pass locally; the webgpu project passes or is skipped with a recorded reason.
- [ ] **P0.7 Toolchain-proof scene** (throwaway; P1 replaces it). R3F `<Canvas>` with the async WebGPURenderer factory (honouring `?renderer=webgl`), `extend` with `three/webgpu`, a cube using `MeshStandardNodeMaterial` with a TSL color node (animated via `time`), a Rapier box falling onto a ground plane (proves the WASM loads), and a corner label showing the actual backend. **AC:** Playwright MCP screenshots on both `?renderer=webgpu` and `?renderer=webgl` show the scene; the label reads the right backend; the console is clean.
- [ ] **P0.8 CI.** `.github/workflows/ci.yml`: triggers on push to main and on PRs; concurrency cancels in-progress runs; pnpm/action-setup + setup-node (from `.nvmrc`) with a cache; `pnpm install --frozen-lockfile`; `pnpm check`; `pnpm build`; install Playwright chromium; `pnpm test:e2e --project=webgl`; upload the report on failure. **AC:** a pushed commit gives a green run (`gh run watch`).
- [ ] **P0.9 Claude workflow verification.** Run `bash scripts/claude/session-context.sh` in the real repo and check the output (Status, git, no warnings). Check `.claude/settings.json` parses (`jq .`). Mark the CLAUDE.md commands ✔ that now exist. Record in MANUAL_SETUP that the owner should accept the project-hooks trust prompt on next launch. **AC:** hook output is correct; docs are updated.
- [ ] **P0.10 Close Phase 0** (SESSION_PROTOCOL §6). **AC:** tag `phase-00-done` pushed; CI green.

**Subagents:** none needed (sequential setup).
**Exit demo:** `pnpm dev` shows the spinning TSL cube and the falling Rapier box on WebGPU and WebGL; CI green on GitHub.
**Docs to update:** ARCHITECTURE §2 (versions), ADR-0006 (final tool versions and the TS decision), CLAUDE.md (Commands ✔), MANUAL_SETUP (statuses), PROGRESS (Environment).

---

## Phase 1: Engine core
**Goal:** The production foundation: layered folders, renderer bootstrap with fallback, scheduler and game loop, typed events, stores, quality tiers, a validated **TSL post pipeline on both backends**, debug tooling, the test hook, and the boot/loading/error flow.
**Depends on:** P0. **Read first:** ARCHITECTURE §1, §3–9, §11, §19; CONVENTIONS; ADR-0001, ADR-0003.

- [ ] **P1.1 Directory skeleton and layer enforcement.** Create the `src/` layout from ARCHITECTURE §3 (only folders with real files; no empty placeholder modules) and the path aliases. Implement `scripts/check-layers.ts` fully (parse imports, map files to layers, report violations with file:line). **AC:** violations fail `pnpm check` with a clear message; unit tests for the layer-mapping function.
- [ ] **P1.2 Capabilities and renderer factory.** `engine/render/capabilities.ts` (WebGPU adapter probe with a timeout, WebGL2, WASM, pointer lock, audio) and `createRenderer` (§5.2), backend selection (flag > setting > auto), device-lost handling, and an "unsupported" screen. **AC:** unit tests for the selection logic; both backends boot; `?renderer=webgl` forces the fallback; a simulated "no WebGPU" picks WebGL.
- [ ] **P1.3 Scheduler and loop.** `engine/core/scheduler.ts` per §6: phases, ordering, tickHz throttling with staggering, fixed-step accumulator (max 4 substeps, dt clamp), enable/disable, dispose, perf marks; plus an R3F driver component that owns rendering. **AC:** unit tests for ordering, throttling, accumulator and substep cap; the demo scene runs through the scheduler.
- [ ] **P1.4 Event bus.** `createEventBus<M>()` + `game/events.ts` skeleton. **AC:** unit tests (typed emit/on, unsubscribe, emit-during-emit safety, listener errors isolated and logged).
- [ ] **P1.5 Stores.** Vanilla zustand stores: `settings` (quality tier, renderer, volumes, FOV, sensitivity, invertY, subtitles, accessibility flags; persisted in localStorage now, moved to the SaveSlice framework in P12) and `flow` (state machine skeleton per §11, with guarded transitions). **AC:** unit tests for the flow transitions and guards; settings round-trip.
- [ ] **P1.6 Quality tiers.** `engine/render/quality.ts` (PRD §6.1 values), applied to pixel ratio and render scale; a heuristic default (adapter info / device memory); a `?quality=` override; change subscription. **AC:** switching tiers at runtime changes the render scale without a reload; unit tests for tier resolution.
- [ ] **P1.7 TSL post pipeline spike → foundation.** Build the pipeline frame from §9.2 with: scene pass → AgX tonemap and exposure → film grain → vignette (TSL), plus the `PostEffect` module interface. Must work on **both** backends. **AC:** screenshots on both renderers; per-effect toggles in the debug panel. **If something fundamental fails** (TSL post unusable on WebGL, R3F incompatibility), STOP: write the findings in PROGRESS, propose options (e.g. a different post approach, or ADR-0001's fallback plan) and ask the owner.
- [ ] **P1.8 Debug tooling and test hook.** `engine/core/flags.ts` (zod URL flags), `engine/core/log.ts` (levels, namespaces, ring buffer), stats-gl overlay, per-phase timing overlay, a leva panel bridge (lazy, dev/`?debug` only), and the `window.__DS__` registry with `ready`, `version`, `renderer()`, `perf()`, `state()`. **AC:** `?debug` shows the overlays; `__DS__.perf()` returns real numbers; prod builds without `?debug` don't include leva (check the bundle).
- [ ] **P1.9 Boot, loading and error UI.** Boot screen (capability check, content/photosensitivity warning), loading screen with progress events, React error boundary plus a fatal-error screen (shows log tail and a reload button), "click to begin" pointer lock, Esc → pause (flow store). **AC:** a forced error shows the fatal screen; pause and resume work; E2E covers boot → playing.
- [ ] **P1.10 E2E and close.** Smoke spec uses `__DS__.ready` on both projects; a perf sanity check (fps > 0, frameMs reasonable). Close the phase. **AC:** tag `phase-01-done`.

**Subagents:** P1.8 (debug tooling) can be a sequential task-worker once P1.3 and P1.4 contracts exist.
**Exit demo:** boot → warning → click to begin → demo scene with post effects on both renderers; `?debug` overlays show per-phase timings.
**Docs to update:** ARCHITECTURE §5.2, §6, §9.2 (verified APIs), ADR-0001 (spike result), CONVENTIONS (any new patterns).

---

## Phase 2: Player controller
**Goal:** First-person movement that feels weighty and good (walk, sprint, crouch, jump, stamina, head-bob, lean), with input rebinding, footsteps, and the flashlight, in a greybox test level. **Milestone M2.**
**Depends on:** P1. **Read first:** GDD §7.1–7.2, §7.4; ARCHITECTURE §6, §12, §13; CONVENTIONS § R3F/TSL.

- [ ] **P2.1 Input system.** `engine/input`: keyboard, mouse (pointer lock, raw delta, sensitivity), gamepad (basic); action map with default bindings plus rebinding from settings; per-frame action states; `__DS__.input` injection. **AC:** unit tests for the mapping and state transitions; rebinding persists.
- [ ] **P2.2 Physics integration and greybox level.** `<Physics paused>` with manual fixed stepping from the scheduler; collision groups; `?level=greybox` with a ground, ramps (20°/35°/50°), stairs (0.18 m and 0.4 m steps), boxes, a low ceiling tunnel (crouch test), a doorway and room, and a small heightfield patch. **AC:** physics runs at a fixed 60 Hz regardless of frame rate (test at a throttled FPS); collider debug view in `?debug`.
- [ ] **P2.3 Character controller.** Rapier KCC capsule; walk/sprint/crouch (capsule resize + ceiling check)/jump with coyote time and buffering; acceleration curves; slope limits; autostep; snap to ground; air control; values from `content/tuning/player.ts`. Pure movement math in testable functions. **AC:** unit tests for the speed and acceleration math; in greybox, climbs the 0.18 m stairs, is blocked by 0.4 m steps and the 50° ramp, can't stand up under the low ceiling; no jitter on slopes.
- [ ] **P2.4 Stamina and noise.** Stamina drain/regen/exhaustion per GDD; `noise:emitted` events from movement with surface multipliers (surface detection stub via collider user data). **AC:** unit tests; the debug HUD shows stamina and noise radius rings in `?debug`.
- [ ] **P2.5 Camera rig.** Mouse look (sensitivity, invert), head-bob by speed (sin curves, scaled; disabled by Reduce Motion), landing dip, crouch height lerp, sprint FOV kick, lean Q/E with collision check, interpolation from physics alpha. **AC:** smooth at 30/60/120 FPS (frame-limit tests); Reduce Motion works.
- [ ] **P2.6 Footsteps.** Stride accumulator → `player:footstep` with a surface ID (audio hooks up in P9); landing and jump events. **AC:** unit test for stride timing vs speed.
- [ ] **P2.7 Flashlight.** A SpotLight on the camera rig with spring lag and sway; a procedural TSL cookie; battery model (GDD §7.2); low-battery flicker; shake-to-recover; focus beam (RMB; cone, range, drain); toggle event. **AC:** unit tests for battery and flicker timing; screenshots in the dark greybox room on both renderers.
- [ ] **P2.8 HUD snapshot.** A lateUpdate system publishes the `playerStats` store at 10 Hz; a minimal debug HUD (stamina, battery) shows only in `?debug` (the diegetic HUD comes in P11). **AC:** no React re-render storm (check with the React profiler or a render counter).
- [ ] **P2.9 E2E and close.** An E2E drives movement through `__DS__.input` (walk to a marker, crouch under the tunnel, sprint until exhausted) and asserts positions and states; screenshots. Close. **AC:** tag `phase-02-done`.

**Subagents:** P2.7 flashlight (sequential) after P2.5 exists.
**Exit demo:** walk, sprint, crouch and jump around the greybox with the flashlight in a dark room; the movement feels right.
**Docs to update:** GDD §7.1/7.2 if tuning changed; ARCHITECTURE §12–13 (verified Rapier stepping API).

---

## Phase 3: Asset pipeline and procedural toolkit
**Goal:** A reproducible, license-tracked pipeline from source to optimized runtime assets, a typed runtime registry, the procedural generation toolkit, and the first material set.
**Depends on:** P2. **Read first:** ASSETS.md (all); ARCHITECTURE §18; ADR-0004.

- [ ] **P3.1 Manifest schema.** `assets/manifest.json` + `scripts/assets/schema.ts` (zod): id, type, source (polyhaven | ambientcg | kenney | quaternius | url | manual | procedural | blender), source id or URL, license, author, attribution, processing preset, group, outputs. **AC:** validation script; tests for the schema.
- [ ] **P3.2 Fetch script.** `pnpm assets:fetch [--only id]`: idempotent downloads into `assets-src/` with checksums and polite rate limiting; Poly Haven API, ambientCG API, direct zips; `manual` entries check `assets-src/manual/...` and print MANUAL_SETUP instructions if missing. **AC:** fetching a sample texture and model works twice (the second run is a no-op).
- [ ] **P3.3 Build script.** `pnpm assets:build`: glTF via gltf-transform (dedup, prune, weld, resample, simplify-LOD presets, meshopt, KTX2 via toktx: UASTC for normals/hero, ETC1S for albedo/ORM), textures → KTX2 with mipmaps, audio → the target format via ffmpeg with loudness normalization (format decided in P9; implement the preset switch now), HDRI → PMREM-friendly KTX2/EXR at reduced size. Outputs go to `public/assets/**`, plus `src/generated/assets.ts` (typed IDs) and `public/credits.json`. **AC:** a deterministic rebuild; the size report printed; budgets from ASSETS.md checked (warn or fail).
- [ ] **P3.4 Runtime asset system.** `engine/assets`: registry, loaders (GLTF + meshopt + KTX2 with `detectSupport`), preload groups with progress, ref-counted cache with deferred disposal. **AC:** unit tests for ref-counting and group progress; a KTX2 texture and a meshopt glb render on both renderers.
- [ ] **P3.5 Procedural toolkit.** `engine/procgen`: seeded RNG (sfc32 or xoshiro128**), noise wrappers (simplex 2D/3D, fbm, ridged, domain warp), Poisson-disk sampling, geometry helpers (UV boxes, cylinders, extrude, merge, bevel-lite), LOD helper. TSL node library in `engine/render/tsl/`: triplanar, grime, rust, peeling paint, moss, wetness darkening, dither fade. **AC:** determinism tests (the same seed gives the same output); a material-ball demo page shows each node.
- [ ] **P3.6 First asset batch.** Terrain (grass, forest floor, mud, gravel, rock), road asphalt, plaster/limewash, brick, slate, rusted tin, wood planks, bark; 1–2 night HDRIs for reference; the ledger is complete. **AC:** budgets are met; credits.json lists every entry.
- [ ] **P3.7 Blender headless harness (optional).** If Blender is installed: `scripts/blender/run.sh <script.py> <out.glb>`, plus a sample parametric prop (electric pole with insulators) going through the pipeline. If not: skip, and note it in PROGRESS and MANUAL_SETUP M0.3. **AC:** a sample glb in the pipeline, or a documented skip.
- [ ] **P3.8 Asset viewer and close.** `?level=assets`: browse assets on both renderers (orbit camera in debug only). Close. **AC:** tag `phase-03-done`.

**Subagents:** P3.2 + P3.3 (scripts) and P3.5 (procgen) are disjoint and can run **in parallel** (worktrees). P3.6 sourcing is good to delegate (sequential).
**Exit demo:** the material balls and imported assets render on both backends; `pnpm assets:build` regenerates everything deterministically.
**Docs to update:** ASSETS.md (actual presets, sources used), ARCHITECTURE §18.

---

## Phase 4: Terrain and chunk streaming
**Goal:** The 2×2 km valley exists: deterministic heights matching the GDD map, streamed chunks with LOD and colliders generated in workers, a TSL splat material, and world bounds, all within budget.
**Depends on:** P3. **Read first:** GDD §6.1; ARCHITECTURE §10, §12, §20; PRD §6.1.

- [ ] **P4.1 World definition.** `content/world/layout.ts`: bounds, chunk size, seed, POI anchors (GDD §6.1 coordinates, flatten radii and heights), road control points, river path, biome rules, exclusion zones. Zod-validated. **AC:** schema tests; layout matches the GDD map.
- [ ] **P4.2 Height function.** A pure `sampleHeight` (bowl + fbm hills + ridges + river valley + POI flattening + road carving with smooth shoulders); `scripts/world/preview.ts` renders a heightmap and layout PNG for visual review (Claude inspects it). **AC:** determinism tests; the preview PNG is committed to `docs/images/` and shows the valley, river, ridge and POI pads.
- [ ] **P4.3 Worker generation.** `workers/chunkgen.worker.ts` + `engine/streaming/worker-pool.ts` (size = clamp(hwConcurrency − 1, 1, 4)): positions, normals and splat weights for LOD 0/1/2, transferable buffers, a typed message protocol, cancellation. **AC:** tests run generation in Node (the same code path); worker round-trip in the browser.
- [ ] **P4.4 Streaming manager.** The chunk lifecycle (§10.2), rings per tier, hysteresis, priority queue, per-frame budget, cancellation; a debug overlay with the chunk grid colored by state. **AC:** unit tests with a fake clock (load/unload ordering, budget adherence, cancellation); no chunk thrash when walking along a boundary.
- [ ] **P4.5 Terrain mesh and LOD.** Per-chunk geometry from worker data; LOD by ring; skirts; a shared material; frustum culling. **AC:** no visible seams or cracks (screenshots at LOD boundaries); build ≤1.5 ms per frame.
- [ ] **P4.6 Terrain colliders.** Rapier heightfield per inner-ring chunk (create and destroy with streaming); a player safety hold if the collider beneath them isn't ready. **AC:** a 10-minute walk with no fall-through (E2E path); collider counts stay bounded.
- [ ] **P4.7 Terrain material.** TSL splatting by slope, height, noise and authored masks (road shoulders, POI pads, river banks); triplanar on steep rock; detail normals; a distance-based detail fade; a wetness uniform hook. **AC:** screenshots at dusk and night (temporary lights), both renderers.
- [ ] **P4.8 World bounds.** Soft (fog density ramp and radio static near the edge, from P9) plus hard (a collider ring, steep terrain); out-of-bounds recovery teleport. **AC:** the player can't leave the playable area.
- [ ] **P4.9 Perf route and close.** E2E `perf-route` v1: fly or walk the highway → bazaar → ridge, recording frame times and streaming ms into `test-results/perf.json`; compare with PRD budgets. Close. **AC:** p95 within budget at High on Dev; tag `phase-04-done`.

**Subagents:** P4.2 (height function + preview) and P4.3 (worker infra) in parallel after P4.1; P4.7 material (sequential).
**Exit demo:** walk from the highway junction into the valley; terrain streams seamlessly with no hitches; the debug grid shows chunk states.
**Docs to update:** ARCHITECTURE §10 (actual numbers), GDD §6.1 if the layout shifted, PERF notes in PROGRESS.

---

## Phase 5: Roads, vegetation and scatter
**Goal:** The valley looks like a monsoon forest with an old highway: spline roads, instanced deodar/pine/oak with LOD and impostors, undergrowth, GPU grass with wind, and roadside props, all within budget.
**Depends on:** P4. **Read first:** GDD §6.1, §13; ARCHITECTURE §9.1, §10; ASSETS.md budgets.

- [ ] **P5.1 Road network.** Spline roads from the layout (centripetal Catmull-Rom), per-chunk road meshes (width, camber, shoulders, edge breakup), a TSL asphalt material (cracks, potholes, patching, puddle mask), milestones and kerbs. **AC:** roads sit perfectly on the carved terrain; screenshots; draw calls counted.
- [ ] **P5.2 Scatter system.** Deterministic per-chunk placement (Poisson + biome rules + masks + exclusions), producing instance buffers per asset type; generated in the worker. **AC:** determinism tests; density follows biome rules.
- [ ] **P5.3 Trees.** Deodar, pine and oak (CC0 or procedural/Blender), LOD0/LOD1 meshes plus impostors (billboard or octahedral) for far rings; InstancedMesh or BatchedMesh per type per chunk; capsule colliders (inner ring); TSL wind sway; dithered LOD transitions. **AC:** a forest at High within budget; no LOD pop visible at walking speed.
- [ ] **P5.4 Undergrowth and rocks.** Ferns, bushes, rocks (colliders on large ones), fallen logs, roots. **AC:** screenshots; budget.
- [ ] **P5.5 Grass.** GPU-instanced grass around the camera (a ring buffer independent of chunks), density from the splat, TSL wind plus player push, distance fade; reduced on WebGL. **AC:** grass radius per tier; ≤1 ms GPU at High (estimated by toggling).
- [ ] **P5.6 Wind system.** A global wind uniform (direction, strength, gust noise) shared by vegetation (later rain and audio); content-driven. **AC:** a visible gust wave moves across the trees.
- [ ] **P5.7 Roadside props.** Electric poles with sagging catenary wires, fictional shop and road signboards (procedural Devanagari/English textures), crash barriers, an abandoned truck and car (low poly), placed by rules along roads. **AC:** screenshots of the highway junction.
- [ ] **P5.8 Perf pass and close.** perf-route v2; fix the top hotspots. Close. **AC:** budgets met at all tiers; tag `phase-05-done`.

**Subagents:** P5.3 trees and P5.5 grass in parallel (disjoint files); P5.7 props sequential.
**Exit demo:** walking the highway at dusk through the deodar forest, with wind moving the trees and grass.
**Docs to update:** ASSETS.md (new assets), ARCHITECTURE §10.2 (scatter data), PROGRESS perf numbers.

---

## Phase 6: Time of day and lighting
**Goal:** A dynamic day/night cycle with a believable sky, sun and moon, CSM shadows, ambient/environment lighting, readable-but-terrifying nights, and a local light manager with streetlights.
**Depends on:** P5. **Read first:** GDD §6.3, §13; ARCHITECTURE §9.3–9.5; PRD §6.1 shadows.

- [ ] **P6.1 Game clock.** Time of day, day/night counters, time scale (GDD §6.3), hold and lock API (the 23:55 hold), events (`time:hour`, dusk, midnight), SaveSlice stub, and `?time=` / `__DS__.setTime`. **AC:** unit tests (scaling, holds, event emission).
- [ ] **P6.2 Sky.** TSL SkyMesh for day/dusk; a night sky node (stars, moon with phase, cloud layer); transitions by sun elevation. **AC:** screenshots at 06:00, 12:00, 18:30, 20:00, 00:00, 03:00.
- [ ] **P6.3 Sun/moon light and CSM.** A directional light following the sun/moon; CSM with per-tier cascades; stabilization (texel snapping); color and intensity curves from a content LUT. **AC:** no shadow swimming while walking; cascade counts per tier.
- [ ] **P6.4 Ambient and environment.** A hemisphere light plus an environment map from the sky (PMREM, refreshed every N game minutes or blended); interior ambient-override volumes (API used in P10). **AC:** no light pops when the env refreshes.
- [ ] **P6.5 Night readability.** Fixed exposure per time band, moonlight minimum, skyglow; tuned via screenshots at 00:00 and 03:00 with the flashlight on and off. **AC:** silhouettes are readable with the flashlight off on a moonlit night; a new-moon night is near-black without the torch (as designed).
- [ ] **P6.6 Local light manager.** Registry, priorities, N active / M shadowed per tier, distance fade, flicker profiles (failing sodium lamp, buzz, surge). **AC:** unit tests for the selection logic; no visible popping.
- [ ] **P6.7 Streetlights.** Sodium-vapour posts along the bazaar road and junction (some dead, some flickering), emissive bulbs, glow; a Director-facing API for "lights die toward the player". **AC:** screenshots; budget.
- [ ] **P6.8 Debug and close.** A time scrubber in the debug panel; a screenshot matrix (times × renderers). Close. **AC:** tag `phase-06-done`.

**Subagents:** P6.2 sky (sequential, research-heavy TSL).
**Exit demo:** scrub dusk → midnight on the highway; streetlights buzz on; the forest goes black except the torch beam.
**Docs to update:** ARCHITECTURE §9.3–9.4 (verified CSM/sky APIs), GDD §6.3 if timings changed.

---

## Phase 7: Weather and atmosphere
**Goal:** The monsoon: a weather state machine, height and distance fog, volumetric light shafts for the torch and streetlights, GPU rain with splashes, wet surfaces and puddles, lightning with delayed thunder, and ambient particles.
**Depends on:** P6. **Read first:** GDD §6.3, §12–13; ARCHITECTURE §9.2, §9.4; PRD §6.1 (volumetrics per tier).

- [ ] **P7.1 Weather state machine.** States (clear, overcast, drizzle, rain, storm, fog-bank), blended transitions, a uniforms bus (wetness, rain intensity, fog density, wind), schedule plus Director overrides, SaveSlice, `?weather=`. **AC:** unit tests for the transition blending.
- [ ] **P7.2 Fog.** TSL height + distance fog tied to time and weather, applied consistently to terrain, vegetation, buildings and sky. **AC:** screenshots of a fog bank rolling over the river valley.
- [ ] **P7.3 Volumetric lighting.** A raymarched or froxel volumetric pass for the flashlight and spot/point lights at half resolution (tiered steps); Low tier uses a cheap cone mesh. Both renderers (simplified on WebGL if needed). **AC:** a visible torch beam in fog; GPU cost within budget per tier.
- [ ] **P7.4 Rain.** GPU particles in a camera-following volume (compute on WebGPU, instanced fallback on WebGL), streaks with motion stretch, ground splashes, indoor and roof occlusion (height/volume test), intensity from weather. **AC:** no rain indoors (test in the greybox room); budget.
- [ ] **P7.5 Wetness and puddles.** A global wetness uniform drives roughness, darkening and specular on materials; a puddle mask with rain ripple normals; reflections via the env map (SSR on Ultra only if affordable). **AC:** screenshots of wet road reflections under a streetlight.
- [ ] **P7.6 Lightning.** Sky flash, light burst with shadows, a delayed `thunder` event by distance (sound comes in P9), a Director API; photosensitivity mode softens flashes. **AC:** a flash sequence works; the photosensitivity setting visibly reduces it.
- [ ] **P7.7 Ambient particles.** Fireflies (clear monsoon nights), indoor dust motes, low mist sheets over the river (cards), drips from eaves (simple). **AC:** screenshots.
- [ ] **P7.8 Perf tuning and close.** A screenshot matrix (clear night, storm, fog × both renderers); perf route. Close. **AC:** budgets met; tag `phase-07-done`.

**Subagents:** P7.3 volumetrics and P7.4 rain in parallel (disjoint).
**Exit demo:** a storm rolls in at night over the highway: fog, rain, torch beam shafts, lightning revealing the forest.
**Docs to update:** ARCHITECTURE §9.2/9.4, PRD §6.1 if per-tier settings changed.

---

## Phase 8: Post-processing and vertical slice
**Goal:** The final post stack, fear-reactive effects, anti-aliasing, auto quality detection with DRS, shader warm-up, and the **"Atmospheric Walk" vertical slice**: the game *looks and feels* like the target. **Milestone M3.**
**Depends on:** P7. **Read first:** ARCHITECTURE §9.2, §9.5, §20; PRD §6; GDD §13.

- [ ] **P8.1 Final post pipeline.** GTAO, selective bloom (emissive), 3D LUT grading (TSL), chromatic aberration, subtle lens distortion, grain, vignette; optional motion blur (Ultra); tier gating; a debug toggle per effect. **AC:** screenshots per tier; GPU ms per effect logged.
- [ ] **P8.2 Fear-reactive and VHS effects.** Uniforms driven by a placeholder `fear` value: vignette tighten, desaturation, chromatic pulse with the heartbeat; a "static/VHS" distortion for radio events and Other Kalaghat (stub look). **AC:** the debug slider shows a smooth progression.
- [ ] **P8.3 Anti-aliasing.** Evaluate FXAA/SMAA/TRAA nodes per tier; pick defaults; handle grass and foliage shimmer. **AC:** a screenshot comparison; the choice is recorded.
- [ ] **P8.4 Auto quality and DRS.** A first-run 5 s benchmark picks the tier; dynamic resolution scaling holds the frame budget (hysteresis); a settings override. **AC:** unit tests for the DRS controller; it behaves well under a throttled CPU/GPU.
- [ ] **P8.5 Shader warm-up.** `compileAsync` all materials (and post variants) behind the loading screen; a hitch detector in `?debug` (frames > 50 ms are logged with context). **AC:** zero hitches > 50 ms on the perf route after the load.
- [ ] **P8.6 Vertical slice "Atmospheric Walk".** Spawn at the highway junction at 18:30 in drizzle; walk to the bazaar edge as night falls, rain builds, streetlights flicker, and a lightning flash reveals a distant figure (a hardcoded test apparition). Compose the existing systems; no new subsystems. **AC:** video-like screenshot sequence; the owner can play it at `?level=slice`.
- [ ] **P8.7 Perf pass #1.** Create `docs/PERF_LOG.md`; measure all tiers on the slice; fix the top 3 hotspots; check WebGL parity. **AC:** PRD budgets met (Dev High p95 ≤ 12 ms target headroom).
- [ ] **P8.8 Browser milestone check and close.** Quick checks on Safari and Firefox (owner-assisted if needed: MANUAL_SETUP); record the results. Close. **AC:** tag `phase-08-done`.

**Subagents:** an `agent-skills:web-performance-auditor` review during P8.7 (read-only) is optional.
**Exit demo:** the Atmospheric Walk vertical slice, the first "wow" moment for the owner.
**Docs to update:** PERF_LOG.md, PRD §6.1 (if tiers were adjusted), ARCHITECTURE §9.2/9.5.

---

## Phase 9: Audio engine
**Goal:** Spatial, procedural, monsoon-rich audio: engine, buses, HRTF voices, occlusion, reverb zones, ambience layering, footsteps by surface, radio DSP, voice and subtitles API, music and stingers.
**Depends on:** P8. **Read first:** GDD §7.3–7.4, §12; ARCHITECTURE §16; ASSETS.md § audio.

- [ ] **P9.1 AudioEngine core.** Context lifecycle (unlock on gesture, suspend on pause or blur), the bus graph with master limiter, volume settings binding, voice pool with priorities and stealing. **AC:** unit tests for pool and priority logic; no clicks or pops on pause and resume.
- [ ] **P9.2 Spatial audio.** Listener on the camera; emitter API and system; HRTF panners; distance models; budgeted occlusion rays → lowpass. **AC:** an emitter behind a wall sounds muffled (verified via node params plus a listening note).
- [ ] **P9.3 Procedural worklets.** Noise (rain, wind, static), drone synth, heartbeat synth; parameters bound to weather, wind and fear. **AC:** rain audio follows the weather intensity.
- [ ] **P9.4 Ambience system.** Zone volumes (forest, bazaar, river, interior); layered beds by time and weather; spatialized random one-shots (owls, dogs, jackals, creaks, distant thunder from P7 events). **AC:** a walk through zones crossfades smoothly.
- [ ] **P9.5 Footsteps.** Surface → sound sets (asphalt, mud, grass, gravel, wood, concrete, puddle, metal/tin); stride from P2 events; landing and jump; a quieter crouch. **AC:** surfaces map correctly in greybox and world.
- [ ] **P9.6 Reverb zones.** A convolver with generated IRs (room, hall, forest, valley, stepwell), crossfades. **AC:** entering the dhaba changes the reverb.
- [ ] **P9.7 Radio DSP and voice/subtitles API.** The AM chain (§16), signal-strength mixing, tuning sweep noise; `playVoice(lineId, { radio?: boolean, position? })` with the subtitle track format and a subtitle UI component. **AC:** a test line plays clean vs radio-processed, with subtitles.
- [ ] **P9.8 Music and stingers.** Sparse music states, stingers via events, ducking under voice. **AC:** stinger on a test event; ducking verified.
- [ ] **P9.9 Asset batch and format decision.** CC0 SFX from Kenney and others per ASSETS.md; decide the audio container from a cross-browser `decodeAudioData` test (Chrome, Safari, Firefox) and record it in ASSETS.md and ADR-0004; MANUAL_SETUP section for optional packs (Sonniss). Close. **AC:** credits updated; tag `phase-09-done`.

**Subagents:** P9.3 worklets and P9.4 ambience content in parallel after P9.1 and P9.2.
**Exit demo:** the Atmospheric Walk now *sounds* like a monsoon night, with footsteps changing on mud, asphalt and puddles.
**Docs to update:** ARCHITECTURE §16, ASSETS.md (format, sources), ADR-0004 (format decision).

---

## Phase 10: Buildings and interiors
**Goal:** A modular building kit, a POI prefab format, enterable interiors, doors, interior lighting and culling, and the first three POIs dressed.
**Depends on:** P8 (and P9 for interior reverb hooks; it can run before P9 if needed). **Read first:** GDD §6.2, §13; ARCHITECTURE §10.4–10.5, §12; ASSETS.md budgets.

- [ ] **P10.1 Modular kit.** 1 m-grid kit pieces (walls with door/window cut-outs, floors, ceilings, stairs, roofs: slate, tin, flat RCC, balconies, shutters), procedural or Blender-generated; materials with TSL grime, moss, peeling and wetness layers. **AC:** a kit showcase level; draw calls via batching.
- [ ] **P10.2 Prefab format and builder.** A zod `PoiPrefab` (pieces, props, lights, interactables, hide spots, spawn markers, audio zones, triggers, collision meshes); a builder producing batched meshes and simplified colliders. **AC:** schema tests; building a test prefab ≤ 2 ms per frame budget (time-sliced).
- [ ] **P10.3 POI placement and LOD.** Placed from the layout with terrain flattening; exterior shell LOD far, full interior near; streamed with chunks. **AC:** no pop at the LOD switch distance; colliders only near.
- [ ] **P10.4 Doors.** Hinged kinematic doors (open, close, slam, locked), physics-blocking, creak events, navmesh link hooks (P13), stable EntityIds. **AC:** E2E: open a door, walk through.
- [ ] **P10.5 Interior rendering.** Ambient override volumes, light-leak prevention (shadowed sun excluded indoors, interior probes or ambient), rain occlusion volumes, reverb link, room-based visibility (portal-lite or occlusion by room AABB + door state). **AC:** no sun or rain leaking indoors; interior draw calls culled when outside.
- [ ] **P10.6 First POIs.** Bhola Dhaba (+ PCO booth, back room), the bazaar main street block (8 facades, 2 enterable shops, the chowk), and Bhairav Mandir. **AC:** screenshots day, dusk and night; `?spawn=poi:dhaba` etc.
- [ ] **P10.7 Props library.** Charpai, tin trunk, steel almirah, rotary phone, transistor radio, lanterns, calendars (generic art), fictional posters, bicycle, gas cylinder, tea-stall set, sacks, hand-pump. **AC:** ledger updated; budgets.
- [ ] **P10.8 Perf and close.** perf-route through the bazaar and dhaba. Close. **AC:** budgets; tag `phase-10-done`.

**Subagents:** P10.7 props (sequential, asset-heavy) while the orchestrator does P10.2–P10.5; the P10.6 POI dressing can be delegated per POI.
**Exit demo:** walk from the forest into the bazaar at night, enter the dhaba through a creaking door; rain stops indoors and the reverb changes.
**Docs to update:** ARCHITECTURE §10.4, ASSETS.md, GDD §6.2 (as-built notes).

---

## Phase 11: Interaction and inventory
**Goal:** Everything you can touch: focus and prompts, items, the survival inventory, examine view, documents, the radio item v1, the wristwatch and hand-drawn map, consumables (placement mechanics), keys and locks, and the diegetic HUD.
**Depends on:** P10. **Read first:** GDD §7.2–7.3, §7.6, §7.10, §11; ARCHITECTURE §14.

- [ ] **P11.1 Interaction system.** Focus ray (2.2 m, 15°), a subtle highlight (TSL rim or fresnel hint, no outlines), prompt glyphs, hold-to-interact rings, kinds per §14, registry tied to EntityIds. **AC:** E2E: focus → prompt → interact.
- [ ] **P11.2 Item definitions.** `content/items` with zod `ItemDef` (en/hi names, description, icon, stack, category, use behaviour id); strings table. **AC:** schema tests.
- [ ] **P11.3 Inventory model.** 8 slots + key pouch + letters folder + tale register; add, remove, use, combine (oil + diya; cells into the flashlight or radio); a pure model plus store plus events. **AC:** unit tests (capacity, stacking, combine rules).
- [ ] **P11.4 Inventory UI (jhola).** The cloth-overlay UI, 3D item renders (render-to-texture or a small R3F view), keyboard and gamepad navigation, accessible labels. **AC:** E2E: open, select, use a cell.
- [ ] **P11.5 Examine view.** Rotate and zoom an item; hidden-detail discovery triggers a flag. **AC:** the payal-inscription test item works.
- [ ] **P11.6 Documents reader.** Paper UI styles (handwritten, typed, printed), Devanagari + English toggle, journal collection. **AC:** sample letters in both scripts render with the correct fonts.
- [ ] **P11.7 Radio item v1.** Equip and hold (with the torch), on/off, tune (scroll/Q/E), a frequency registry (content), signal strength from distance and heading, static from proximity to tagged sources (creature hooks come in P13), noise emission, ear-cover action. **AC:** unit tests for the signal math; tuning to a test source plays a test broadcast.
- [ ] **P11.8 Watch and map.** Raise-wrist watch (T) showing game time and the hold; Bhola's hand-drawn map with discovered-area annotations (no player arrow except near landmarks). **AC:** screenshots.
- [ ] **P11.9 Consumables and placement.** Batteries, matches, diya placement and lighting (rain extinguish rule), an iron nail on thresholds, a salt line pour; events and effect volumes (creature reactions come in P13/14). **AC:** E2E: place a diya, light it, and see its safe-radius volume in debug.
- [ ] **P11.10 Keys, locks and close.** Key items, locked doors and containers, world-delta persistence hooks; E2E: pick up a key, unlock a door. Close. **AC:** tag `phase-11-done`.

**Subagents:** P11.4 inventory UI and P11.6 documents UI in parallel (disjoint UI folders) after P11.2 and P11.3.
**Exit demo:** pick up cells, load the torch, read a letter in Hindi/English, tune the radio to a test signal, unlock the dhaba's back room.
**Docs to update:** ARCHITECTURE §14, GDD §7.10 (as built).

---

## Phase 12: Game flow, save/load and menus
**Goal:** A complete game shell: the full flow state machine, SaveSlice framework with IndexedDB and migrations, save points and autosave, the title menu (the radio dial), pause, settings with accessibility, and death and reload. **Milestone M4.**
**Depends on:** P11. **Read first:** ARCHITECTURE §11, §17; GDD §7.11, §11; PRD §6.4–6.5.

- [ ] **P12.1 Flow state machine (final).** All states and transitions, guards, side effects (pause scheduler phases, suspend audio). **AC:** unit tests for every transition.
- [ ] **P12.2 Save framework.** `SaveSlice`, `SaveManager`, IndexedDB adapter, validation, migration chain, quarantine, thumbnails. **AC:** unit tests: round-trip, migration v1→v3, corrupted data quarantined, partial-slice failure handling.
- [ ] **P12.3 Slices.** player, inventory, world deltas, clock and weather, AI stub, narrative stub; settings migrated from localStorage to their own store key. **AC:** unit tests per slice.
- [ ] **P12.4 Save points and autosave.** Deep Sthaan shrines (light the diya → save), 3 manual slots + autosave; the save-slot UI with thumbnail, chapter and time. **AC:** E2E: save → reload page → continue restores position, inventory and a door state.
- [ ] **P12.5 Title screen.** The radio-on-windowsill scene with rain; dial-tuning menu (Naya Khel, Jaari Rakhein, Load, Settings, Credits); bilingual labels. **AC:** keyboard, mouse and gamepad navigation; screenshots.
- [ ] **P12.6 Settings UI.** Graphics (tier + overrides), audio volumes, controls (rebinding UI), sensitivity, invert, raw mouse input (pointer lock `unadjustedMovement`, off by default; deferred from P2.1 because it feels very different on a Mac trackpad), FOV, accessibility (subtitles size and background, reduce motion, photosensitivity, colour-blind-safe glyphs, hold/toggle, gentle mode), language stub. **AC:** every setting applies live and persists.
- [ ] **P12.7 Pause, death and loading.** Static-screen pause with the dial menu, death fade and reload of the last save, loading screen with lore tips. **AC:** E2E: die (`__DS__` kill) → reload.
- [ ] **P12.8 Close.** Full E2E: new game → shrine save → reload → continue. A Safari check (owner-assisted). **AC:** tag `phase-12-done`.

**Subagents:** P12.5 title scene and P12.6 settings UI in parallel after P12.1.
**Exit demo:** title → new game → walk → save at a shrine → refresh the browser → continue exactly where you were.
**Docs to update:** ARCHITECTURE §11, §17 (as built), PRD §6.4.

---

## Phase 13: AI foundations (Chudail)
**Goal:** A reusable AI framework (navmesh tiles, perception, memory, HFSM, locomotion, animation, AI LOD, spawning) and the **Chudail** fully working end to end, including learning and backward footprints.
**Depends on:** P12. **Read first:** GDD §8.1, §7.4–7.5, §7.7; ARCHITECTURE §15, §12.

- [ ] **P13.1 Navigation spike → implementation.** Compare recast-navigation (WASM, tiled) with navcat (pure JS) on tile build time in a worker, query speed and API fit; write ADR-0007. Implement a tiled navmesh per chunk from collision geometry in `navmesh.worker`, tile add/remove with streaming, off-mesh links for doors, and path queries. **AC:** ADR-0007; navmesh debug draw; paths across chunk borders.
- [ ] **P13.2 Perception.** Sight (cone, range modulated by the target's light level and crouch, LOS via the shared ray budget), hearing (`noise:emitted` with distance and occlusion attenuation), awareness meter with decay, scent trail hook. **AC:** unit tests for the math (cone, attenuation, awareness integration).
- [ ] **P13.3 Blackboard and memory.** Last known position, heard positions, player habit stats (hide-spot types used, routes, flashlight use); SaveSlice. **AC:** unit tests.
- [ ] **P13.4 HFSM framework.** Typed states, enter/exit/update, transition conditions, nested states, debug labels and history. **AC:** unit tests with a toy creature.
- [ ] **P13.5 Locomotion and animation.** Path following + steering, speed modes, turning and root alignment; creature body from a rigged CC0 base plus procedural animation (IK feet, head look-at, jerky "wrong" motion layers); backward feet (foot bones rotated 180°). **AC:** screenshots and short frame sequences; no foot sliding at the walk speed.
- [ ] **P13.6 AI LOD and spawner.** Near/Far/Dormant, abstract far movement on a waypoint graph, spawn out of sight on the navmesh, despawn rules, creature registry, SaveSlice. **AC:** unit tests for the LOD switching logic.
- [ ] **P13.7 Chudail.** All states per GDD §8.1, lure audio (placeholder until VO), iron counters, hide-spot search with learning, catch → death sequence placeholder → reload, tuning from content. **AC:** E2E: `__DS__.spawn('chudail')` near the player → make noise → `investigate` → line of sight → `chase` → hide → `search` → lose → `wander`; state transitions asserted.
- [ ] **P13.8 Backward footprints.** Decals (TSL projected quads) along her path in mud and wet ground, oriented backwards, fading over time. **AC:** screenshots; a perf cap on the decal count.
- [ ] **P13.9 AI debug overlay and close.** Paths, cones, awareness bars, current state labels in `?debug`. Close. **AC:** tag `phase-13-done`.

**Subagents:** P13.1 nav spike (research, sequential); P13.2 + P13.4 in parallel (pure logic, disjoint).
**Exit demo:** in the forest at night, the Chudail hears you, stalks, chases; you hide in an almirah and she searches it the second time you use one.
**Docs to update:** ARCHITECTURE §15, ADR-0007, GDD §8.1 (tuning as built).

---

## Phase 14: Creature roster and Horror Director
**Goal:** The fear machine: the fear/heartbeat system, the Horror Director with pacing and a scare library, the Pishach pack, the Nishi call mechanic, the Listeners, hiding (full), and death sequences. **Milestone M5.**
**Depends on:** P13. **Read first:** GDD §7.5–7.9, §8.2–8.6, §9; ARCHITECTURE §15.

- [ ] **P14.1 Fear (Dhadkan).** Inputs → BPM model → outputs (heartbeat audio, post uniforms, camera sway, hallucination chance, panic); SaveSlice. **AC:** unit tests; a debug graph.
- [ ] **P14.2 Horror Director.** The tension model, pacing state machine (Relax/Build/Peak/Fade), budgets and cooldowns, context tags, spawn requests, adaptive mercy; a debug panel with the tension graph. **AC:** a pacing simulation test (a 20-minute synthetic run yields the expected state distribution and cooldowns are respected).
- [ ] **P14.3 Scare library.** A zod `ScareDef`; executors (sound at position, light sequences, door slam, apparition spawn, radio burst, object moves while unseen, meta scares); **≥ 25 scares**. **AC:** each scare is triggerable via `__DS__` and verified by screenshot or log.
- [ ] **P14.4 Pishach pack.** A pack coordinator (alpha, flank, encircle), light aversion (focus-beam freeze, fire flee, salt block), scent trail, wound mechanic. **AC:** E2E: a pack spawned at the ghat greybox encircles; the focus beam freezes one.
- [ ] **P14.5 Nishi.** Director spawn rules, spatialized calls (placeholder voices), look-away and approach detection, ear-cover counter, punishment sequence, a story API for scripted third calls. **AC:** unit tests for the detection math; E2E: turning toward the call → death; looking away → survive.
- [ ] **P14.6 Listeners.** Instanced silhouettes and impostors per POI; move-when-unobserved during the broadcast (frustum + occlusion with a budget); grab effect; diya repel. **AC:** a stress test with 500 visible Listeners within budget.
- [ ] **P14.7 Hiding (full).** All hide-spot types, peek camera, hold breath, AI search integration, Chudail learning hooks. **AC:** E2E.
- [ ] **P14.8 Death sequences.** Short first-person sequences per creature; respawn integration. **AC:** each is triggerable and returns to the last save.
- [ ] **P14.9 Balance and close.** Scripted playtests via `__DS__` (tension curve logs), tuning pass. Close. **AC:** tag `phase-14-done`.

**Subagents:** P14.3 scare content (sequential) after the executors exist; P14.4 and P14.6 in parallel (disjoint creature folders).
**Exit demo:** a 10-minute night walk where the Director builds dread, a Nishi calls in Sharda's voice, the Chudail stalks, and a pack waits at the ghat.
**Docs to update:** GDD §7.8–7.9, §8, §9 (tuning as built); ARCHITECTURE §15.

---

## Phase 15: Narrative systems
**Goal:** The machinery of the story: flags, objectives, triggers, scripted sequences, chapter manager, the Midnight Broadcast with the Other Kalaghat shift, radio v2 (ghost broadcasts, direction-finding), riddles, the voice-line pipeline, and the endings framework. **Milestone M6** (story skeleton playable start to finish with placeholder content).
**Depends on:** P14. **Read first:** GDD §2.4, §4, §5, §7.3, §10; ARCHITECTURE §8, §11; ADR-0009 (voice lines).

- [ ] **P15.1 Flags and objectives.** Typed flag keys, an objectives graph (prerequisites, completion conditions via events), journal UI (objectives, tales, notes); SaveSlice. **AC:** unit tests for the graph evaluation.
- [ ] **P15.2 Triggers.** Enter/exit/look-at/time-window/flag triggers with conditions and actions (data-driven). **AC:** unit tests; E2E sample.
- [ ] **P15.3 Scripted sequences.** A timeline system (camera nudge, input slowdown, VO, set time and weather, spawn/despawn, fades, Director lock) with first person always kept. **AC:** a sample sequence runs, can be skipped in debug, and is save-safe.
- [ ] **P15.4 Chapter manager.** Prologue, Nights 1–5, Epilogue: time windows, the 23:55 hold condition, POI availability, Director profiles, creature sets, chapter cards; SaveSlice; `__DS__.skipTo`. **AC:** E2E skips through every chapter.
- [ ] **P15.5 Midnight Broadcast.** Radios switch on everywhere, Listeners activate, the Other Kalaghat transition (post, fog, sky, lighting, upward rain, world-variant props), name-reading VO, the ear-cover "hearing your name" rule, completion conditions. **AC:** E2E: trigger the broadcast; screenshots of the Other Kalaghat on both renderers.
- [ ] **P15.6 Radio v2.** Ghost broadcasts (location- and time-gated), antenna direction-finding with the signal needle, tales collected via radio, the register loop with the name gap. **AC:** E2E: triangulate a test source.
- [ ] **P15.7 Riddles.** Riddle definitions, answer words at frequencies, hold-to-answer, consequences (tale burn, Director Peak), the final-riddle silence and Third Call sequence. **AC:** unit tests for the answer logic; E2E for each outcome type.
- [ ] **P15.8 Voice pipeline.** Create `docs/VOICE_SCRIPT.md` (all ~250 lines: ID, speaker, Hindi, English subtitle, direction, radio flag). Placeholder audio (synth beeps plus subtitles) until the real lines arrive. **Generate the lines with ElevenLabs `eleven_v4` (ADR-0009):** a casting table `src/content/audio/voices.ts` (speaker → voice ID, settings, model), `scripts/audio/generate-vo.ts` (key from `.env.local`, hash cache, `--dry-run` with character cost + quota check, raw output to `assets-src/vo/`), then `scripts/audio/process-vo.ts` (ffmpeg: trim, normalize, radio variant) → `public/assets/audio/vo/`. The owner approves the casting from short auditions (MANUAL_SETUP M15.1). Owner-recorded files dropped into `assets-src/vo/` must also work. **AC:** the pipeline generates and processes a sample line end to end; dry-run reports cost and quota.
- [ ] **P15.9 Endings framework.** The three ending sequences plus the secret ending (skeleton), the credits roll from credits.json, post-credits, the real-midnight check (browser clock), New Game+ flag. **AC:** E2E reaches each ending via debug skips.
- [ ] **P15.10 Story skeleton E2E and close.** `story-skeleton.spec.ts`: prologue → nights → each ending with placeholder content, zero console errors. Close. **AC:** tag `phase-15-done`.

**Subagents:** P15.8 voice script writing (sequential, creative); P15.1–P15.2 and P15.6 in parallel.
**Exit demo:** play the skeleton from the dhaba to an ending, with a Midnight Broadcast shifting the world into Other Kalaghat.
**Docs to update:** GDD §4–5 (as built), ARCHITECTURE §8 (events), MANUAL_SETUP (voice lines), VOICE_SCRIPT.md, ADR-0009 (as built).

---

## Phase 16: Content, Prologue + Nights 1–2
**Goal:** The first half of the game, fully authored and dressed: the Prologue, Night 1 and Night 2, their POIs, puzzles, tales 1–10, documents and ghost broadcasts.
**Depends on:** P15. **Read first:** GDD §4 (Prologue, N1, N2), §6.2, §10; VOICE_SCRIPT.md; ARCHITECTURE §21 (recipes).

- [ ] **P16.1 Prologue.** The end of the jeep drive (scripted breakdown at the barricade), the abandoned truck vignette, Bhola Dhaba, tutorial beats (movement, torch, radio, inventory, shrine), the first scripted Nishi call. **AC:** a first-time player learns every core verb with no text walls.
- [ ] **P16.2 Bazaar complete.** Full dressing, Rajmahal Talkies (interior + projection room), bus stand, the radio repair shop, the tea stall Listeners, vignettes, ghost broadcasts. **AC:** screenshots; perf.
- [ ] **P16.3 Night 1 line.** The relay gate (locked), the transformer fuse puzzle, the forest shortcut and Chudail scripted encounter, Midnight Broadcast #1 at the chowk ("Bhola Prasad Joshi"), Riddle 1. **AC:** a playthrough E2E plus a manual-style run report.
- [ ] **P16.4 Post Office and Telephone Exchange.** Interiors, letter sacks, the switchboard patch-cord puzzle connecting to 1986. **AC:** puzzle E2E.
- [ ] **P16.5 PHC and school hostel.** The cholera ward, records (Vikram's file), the morgue Pishach encounter. **AC:** screenshots; E2E.
- [ ] **P16.6 Night 2 line.** The letters revelation, the phones-ringing set piece, Bhola vanishing mid-call, Riddle 2. **AC:** E2E.
- [ ] **P16.7 Collectibles.** Tales 1–10, ~20 documents, ~10 ghost broadcasts, shrines placed, map annotations. **AC:** the completion tracker counts them.
- [ ] **P16.8 Playtest pass and close.** Prologue → end of Night 2 with no debug skips (E2E with `__DS__` assists only for input), a perf pass per POI, a polish list. Close. **AC:** tag `phase-16-done`.

**Subagents:** POI dressing per POI (P16.2, P16.4, P16.5) in parallel (disjoint `content/pois/*` files); the orchestrator owns the quest lines.
**Exit demo:** the first ~45 minutes of the game, playable start to finish.
**Docs to update:** GDD (as-built deviations), VOICE_SCRIPT.md, PROGRESS polish list.

---

## Phase 17: Content, Nights 3–5 + endings
**Goal:** The second half and the endings: the haveli, Kaal Ghat, the memory sequence, the relay station climax, all 25 tales, and the 3 endings + secret. **Milestone M7.**
**Depends on:** P16. **Read first:** GDD §4 (N3–N5, Epilogue), §5, §2.4; VOICE_SCRIPT.md.

- [ ] **P17.1 Rawat Haveli and the baoli.** All spaces, the ledger, Kamini's diary, the prayer-room combination, the valve puzzle in the stepwell, the optional payal quest, Riddle 3, Dinesh's broadcast. **AC:** E2E; screenshots.
- [ ] **P17.2 Kaal Ghat, the bargad, the river, the iron bridge.** The Vetala reveal, peak Pishach, the mashaal. **AC:** E2E; perf with the pack and fire.
- [ ] **P17.3 Memory sequence (1986).** Child Vikram (camera height, speed, voice), the living town variant (lights, people fading as names are read), the studio glass moment. **AC:** a playable sequence; screenshots.
- [ ] **P17.4 Relay station and the mast.** Staff quarters (the childhood home), the generator puzzle, the studio, the mast climb with the Vetala pursuit in a storm, the final riddle, the ending choice. **AC:** E2E per choice.
- [ ] **P17.5 Endings.** A, B, C and the secret: full sequences, epilogues, credits, post-credits sting; real-midnight egg. **AC:** E2E reaches each one.
- [ ] **P17.6 Collectibles complete.** Tales 11–25 (Tale 25 teaches silence), the remaining documents and broadcasts, completion balance. **AC:** the tracker reports 25/25 is reachable; the true ending is gated correctly.
- [ ] **P17.7 Full playthrough reports and close.** E2E to every ending; one long manual-style run report (issues → the P18 list). Close. **AC:** tag `phase-17-done`.

**Subagents:** P17.1, P17.2 and P17.4 POI dressing in parallel; the orchestrator owns the narrative scripting and endings.
**Exit demo:** the complete game, start to each ending.
**Docs to update:** GDD (as built), VOICE_SCRIPT.md, PROGRESS issue list for P18.

---

## Phase 18: Performance, polish and QA
**Goal:** Ship quality: profiling, budgets everywhere, a memory soak, load times, the browser matrix, accessibility completeness, a bug bash, and a polish pass.
**Depends on:** P17. **Read first:** PRD §6–7; PERF_LOG.md; the PROGRESS issue list.

- [ ] **P18.1 Profiling pass.** CPU and GPU timings at every POI and tier; draw calls, triangles, memory; fix the hot list. **AC:** PERF_LOG updated; budgets met.
- [ ] **P18.2 Memory soak.** A 30-minute streaming soak E2E (heap and GPU memory stable ±10%); fix leaks. **AC:** soak passes.
- [ ] **P18.3 Load time and bundle.** Code splitting (title vs game), preload group tuning, compression, the asset size audit. **AC:** PRD §6.2 targets met.
- [ ] **P18.4 Browser matrix.** Chrome, Edge, Safari, Firefox (WebGPU and fallback); document workarounds; owner-assisted checks via MANUAL_SETUP. **AC:** the matrix table in PERF_LOG/PRD.
- [ ] **P18.5 Accessibility and settings review.** Every PRD §6.5 item; subtitle timing and quality; remapping edge cases. **AC:** checklist complete.
- [ ] **P18.6 Bug bash with reviewers.** Run `agent-skills:code-reviewer` and `agent-skills:web-performance-auditor` subagents (read-only) over the key modules; triage; fix critical and high. **AC:** zero open critical/high.
- [ ] **P18.7 Polish.** Audio mix, lighting per POI, scare timing, UI polish, typos and translations. **AC:** polish list closed or deferred with reasons.
- [ ] **P18.8 Close.** **AC:** tag `phase-18-done`.

**Subagents:** the reviewers in P18.6; parallel polish per area.
**Exit demo:** a full game at a stable 60 FPS on Target-class hardware with no known critical bugs.
**Docs to update:** PERF_LOG.md, PRD (the browser matrix as tested), README.

---

## Phase 19: Release
**Goal:** Ship v1.0.0 on static hosting with credits, warnings, offline support (S), a final QA pass on the deployed URL, and release notes. **Milestone M8.**
**Depends on:** P18. **Read first:** PRD §4, §6.2, §6.6; ASSETS.md § credits; MANUAL_SETUP § Phase 19.

- [ ] **P19.1 Production build config.** Base path, sourcemaps policy, `__DS__` stripped unless `?debug`, environment flags, cache-busting. **AC:** the build is inspected; no debug code is present without the flag.
- [ ] **P19.2 Hosting.** Cloudflare Pages (MANUAL_SETUP: the owner creates the account and connects the GitHub repo, or provides an API token for `wrangler`), headers (cache, MIME for ktx2/wasm), compression; preview deploys. **AC:** the game is live at a pages.dev URL.
- [ ] **P19.3 Final screens.** The credits and licenses screen from credits.json, content and photosensitivity warnings, about and version. **AC:** screenshots.
- [ ] **P19.4 Offline (should).** A service worker caching the shell and the core assets; an update prompt. **AC:** reload offline after a full play session works.
- [ ] **P19.5 Deployed QA.** Playwright smoke and story-skeleton against the deployed URL; a manual checklist with the owner. **AC:** green.
- [ ] **P19.6 Release.** README final, CHANGELOG, version 1.0.0, tag `v1.0.0`, `gh release create` with notes (ask the owner before publishing). **AC:** release published.
- [ ] **P19.7 Postmortem and backlog.** `docs/POSTMORTEM.md`, and a post-1.0 backlog in PROGRESS. Close. **AC:** tag `phase-19-done`.

**Exit demo:** the owner shares a URL, and anyone with a modern browser can play DEAD SIGNAL.
**Docs to update:** README, CHANGELOG, POSTMORTEM, PROGRESS.
