# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 2 (Player controller)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P2.9 E2E and close (E2E done; phase close remaining)
- **Next action:** Phase 2 continues: finish P2.9's phase close (see its `resume:` note). All code tasks P2.1–P2.8 are done and pushed.
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-24, Phase 2 started

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | complete | `phase-01-done` |
| 2 | Player controller | in_progress | — |
| 3 | Asset pipeline & procedural toolkit | not_started | — |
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

Phase 2, Player controller (milestone M2, walkable greybox). Delegation plan: none. The plan's optional P2.7 subagent isn't worth a brief here: the flashlight hangs off the camera rig built in P2.5 in the same session, and context is ample.

- [x] **P2.1 Input system.** `engine/input` (codes, bindings, gamepad, `createInput` + `input.poll` system), actions and defaults in `content/input/bindings.ts`, tuning in `content/tuning/input.ts`, `settings.bindings` overrides (lenient per entry), `useGameInput` in GameRoot with live rebinding, `__DS__.input` + `state().input`. 31 new unit tests; runtime (dev, Playwright MCP): real keys → held actions, injection, unknown action throws, a saved rebinding (jump → J) applies after reload; 0 console errors.
- [x] **P2.2 Physics integration and greybox level.** Greybox as data (`content/levels/greybox.ts`, `LevelSchema`), the default level and `?level=greybox`; demo scene removed. One merged mesh per surface with a TSL world grid; 54 static colliders built on the Rapier world with surface-by-handle; heightfield order verified by ray casts (0.4105 m measured = expected). Collision groups + presets (`engine/physics/groups.ts`), collider wireframes (`?debug`, Physics folder / `__DS__.colliders`), debug frame limiter (`__DS__.frameLimit`). 60.0 steps/s at 100/30/24 FPS on WebGPU and WebGL (new `physics.spec.ts`); 15 FPS drops to 55.6 by the 4-substep cap (documented). 25 draw calls, 3.6k tris. E2E 16/16.
- [x] **P2.3 Character controller.** Rapier KCC capsule (`game/player/`: `Player.tsx`, `body.ts`, intent/controller/camera systems, pure `movement.ts`), tuning in `content/tuning/player.ts` (GDD §7.1), hold/toggle sprint and crouch in settings, live Player panel folder, `__DS__.teleport` + `state().player`. Two Rapier 0.19 KCC quirks found and fixed through headless repros against its source (grounded moves need a 1 mm downward probe for snap-to-ground; only contacts above step height may clip velocity, or stairs stall). 17 math tests + 10 headless controller tests on the real greybox colliders (stairs, ledges, ramps, tunnel, slope jitter < 2 mm/step, jump apex 0.9 m, wall sliding); in-game: same results via `__DS__.input`; new `player.spec.ts` (E2E 20/20). Controller 0.08–0.10 ms/frame.
- [x] **P2.4 Stamina and noise.** Pure `stamina.ts` / `noise.ts` (GDD §7.1/§7.4, tuning in `content/tuning/player.ts` + `noise.ts`), stamina gates sprint in the controller, `player.noise` system (4 Hz `noise:emitted` pulses, landing noise from `player:landed`), first real `GameEvents` (noise, jumped, landed), per-game `SurfaceMap` (level registers, controller reads contact or a short ground ray), `?debug` noise rings + overlay line (`registerOverlayLine`), `state().noise`. 8 unit + 3 new headless tests (surfaces under every patch, exhaustion, landing surface). In-game: tin walk 8 m, sprint 16 m, exhausted at 9.9 → breathing 6 m; rings on WebGPU and WebGL; 0 errors.
- [x] **P2.5 Camera rig.** `camera-rig.system.ts` + pure `camera.ts` (tuning `content/tuning/camera.ts`): alpha-interpolated eye, crouch eye blend, footstep-locked head-bob (shared `sim.stepPhase`, stride in player tuning), landing spring, lean ±12° with a head sweep (pivot near the feet, ~30 cm), sprint FOV +4° over `settings.fovDeg`, Reduce Motion. Also replaced P2.3's ground probe with the controller's own snap (a probe of any size made the KCC hiccup on flat ground; found while testing smoothness). 8 camera-math + 9 headless rig tests (steady eye speed at 30/60/120/144 FPS, bob vs Reduce Motion, landing dip, crouch blend, FOV kick, lean stops at a wall) + flat-ground regression; browser: 1.600 m/s every frame at native and 30 FPS, bob 22 mm → 0 with Reduce Motion, roll −11.97°, FOV 78.98; new E2E (22/22, twice under load). `__DS__.settings`, `state().camera`.
- [x] **P2.6 Footsteps.** `player:footstep { pos, surface, speedMps, foot }` from the controller when `sim.stepPhase` crosses a whole number (`footfallsBetween`; same instant as the bob's low point), alternating feet; jump and landing events were already there (P2.4). Unit tests: stride timing vs speed (walk 22, sprint 33, crouch 20 steps in 10 s; rate rises with speed); headless: alternating gravel footsteps, none still or airborne. Browser: 0 idle, wood on the stairs, 3.33 steps/s sprinting. `state().footsteps`.
- [x] **P2.7 Flashlight.** `FlashlightRig` (SpotLight in the hand, spring lag on the view, step sway, idle drift; shadows on Medium+), procedural TSL cookie through three's `light.colorNode` (a TSL `Fn`; core, reflector ring, bulb spot, lens scratches, plus a dim spill around the 28° beam), pure battery/flicker/shake logic (6 min cell, focus 3× drain and 12° cone, flicker below 15% as a function of time, gentle in photosensitivity mode, shake = 3 presses in 1 s → 6 s full beam, once per 30 s, mashing ignored after a shake), `flashlight:toggled`/`shaken` events, debug folder + `__DS__.flashlight`. Found and fixed: a plain-function cookie crashed three's lights cache key; a fourth press after a shake switched the light off. 10 unit tests; dark-room screenshots WebGPU + WebGL (room, crates, focus, low cell); new E2E; torch on with shadow pass: CPU 1.32 ms, p95 11.7 ms.
- [x] **P2.8 HUD snapshot.** `playerStats` vanilla store (whole-percent fields + pure `sampleStats` change detection), created in `main.tsx` and passed down (`game` can't import `ui`); `player.stats` publisher (`lateUpdate`, 10 Hz from `content/tuning/hud.ts`); flashlight state lifted into `Player` (with `level`) so both systems share it; `ui/debug/DebugHud` (`?debug`, top centre, per-field selectors) with a commit counter in `state().hud`. Tests: change detection; ≤10 writes/s at 30/60/144 FPS and 0 when idle. Browser: 7.3 commits/s sprinting; WebGPU + WebGL screenshots.
- [~] **P2.9 E2E and close.** E2E done: `movement.spec.ts` (walk spawn → gravel → mud steering through `__DS__.input.look` per frame in-page; sprint until exhausted → walk + breathing → recover) on top of `player.spec.ts` (stairs, tunnel, camera smoothness, torch). Perf spec now measures after warm-up (`__DS__.perfReset()`; load-time shader compiles on software GL broke its p95 under parallel load). E2E 28/28 twice; pnpm check 234 tests; build OK (game chunk 1.31 MB gzip).
  - resume: phase close only (SESSION_PROTOCOL §6): exit-demo pass on the production build with Playwright MCP on WebGPU and WebGL (walk/sprint/crouch/jump + torch in the dark room `roomCenter`; screenshots, console), perf numbers (`?debug` overlay: CPU per phase, p95), ADR-0011 (player controller on Rapier's KCC with our own ground snap; findings in ARCHITECTURE §12), CLAUDE.md URL flags (`?level` now acts), Session Log, Phase Overview, clear Current Phase/Decisions, tag `phase-02-done`, push with tags, check CI.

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
- P2.1 default bindings: no Ctrl anywhere (browsers keep Ctrl+W/D/S under pointer lock, so a Ctrl crouch would close the tab). Crouch → C, so ear-cover moves C → V (GDD §7.3, §7.9 updated). Interact → LMB because Q/E are lean (GDD §7.1), as in Amnesia. Radio → X. Esc isn't an action (pause stays in `app/pause-controls.ts`). Recorded in ARCHITECTURE §13.
- P2.1 tap semantics: a press and release between two polls counts as one frame of `held` (wheel notches use the same path).
- P2.2 level colliders are created directly on the Rapier world, not as React components (one effect, handles map to surfaces, explicit removal guarded against @react-three/rapier freeing its world first). Dynamic crates still use `<RigidBody>` for mesh sync.
- P2.3 `@dimforge/rapier3d-compat` 0.19.2 added as a **devDependency** at the exact version @react-three/rapier already pulls (lockfile: one copy), so unit tests run the real KCC headless. Bump it only together with @react-three/rapier (ARCHITECTURE §2).
- P2.7 the torch beam keeps the GDD's 28° (12° focused) and adds a dim spill (light cone 1.7× the beam, shaped by the cookie), because a bare 28° cone read as a hard-edged stage spot. Photosensitivity mode slows and softens the low-battery flicker (3 Hz, 60% depth; GDD §11 updated).
- P2.5 the controller snaps to the ground itself (Rapier's snap off): any downward probe made the KCC hiccup on flat ground (found by the camera smoothness test). Lean pivots near the feet (0.2 m): from the hips (0.95 m) 12° moves the eye only 14 cm, less than the capsule radius, so the GDD's collision check could never act.
- P2.3 crouch toggles by default and sprint is held (settings `controls`); sprinting or jumping out of a toggled crouch stands up instead. Sprint needs forward input ≥ 0.5 (no sideways sprint).
- P2.2 the fixed step holds 60 Hz down to ~16 FPS; below that the existing 4-substep cap drops time (sim slows) rather than spiral. Kept as designed in P1.3.
- P2.1 no `unadjustedMovement` pointer lock: raw (unaccelerated) input feels very different on a Mac trackpad; revisit as a settings option with the P12 settings menu.

## Known Issues / Tech Debt
- Debug panel (since P1): leva shows each control's value from when its folder registered; values changed elsewhere (`__DS__`, the game, e.g. the Flashlight `on` toggle after pressing F) aren't reflected until the folder re-registers. Harmless for tuning; fix with a periodic `get()` refresh in `DebugPanel.tsx` if it gets in the way.
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.

## Session Log (newest first)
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
