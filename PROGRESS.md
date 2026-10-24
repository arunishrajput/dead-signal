# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 2 (Player controller)
- **Phase status:** not_started  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** none
- **Next action:** Start Phase 2. Copy its tasks from `docs/BUILD_PLAN.md` § Phase 2 into "Current Phase" below, then begin P2.1. Carried from Phase 1: (1) P2.2's manual fixed stepping already exists (`<Physics paused timeStep="vary">` + `engine/physics/PhysicsStepper.tsx`, ARCHITECTURE §6); Rapier's own mesh sync snaps to the latest step (alpha 1), so the player and camera must interpolate with `scheduler.ctx.alpha` (P2.5). (2) The demo scene (`game/demo/`) is a stand-in; replace it with the greybox level. (3) Register systems from effects that create them inside (CONVENTIONS §8.1), expose test hooks with `exposeDebug`/`exposeDebugState`, and add tuning controls with `registerDebugFolder`. (4) Pointer lock and Esc/pause already live in `app/pause-controls.ts`; P2.1's input system should read raw mouse deltas only while `document.pointerLockElement` is set. (5) E2E: `startGame(page)` in `tests/e2e/fixtures.ts` clicks through boot and loading.
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-24, Phase 1 closed (tag `phase-01-done`)

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | complete | `phase-01-done` |
| 2 | Player controller | not_started | — |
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

_(empty: Phase 2 not started. Phase 1 completed P1.1–P1.10; details are in the git history (`git log phase-00-done..phase-01-done`) and the Session Log.)_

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
_(empty: Phase 1's durable decisions are in ADR-0010 (post pipeline stages) and ARCHITECTURE §4, §5.1–5.2, §6, §7, §8, §9.2, §9.5, §11, §19 (each marked with the P1 task that verified it).)_

## Known Issues / Tech Debt
- Tooling (2026-10-24, P1.6): after an MCP reconnect, the Playwright MCP refused to launch ("Browser is already in use" for its profile): a stale server from before the reconnect still holds it. Not killed, in case another session owns it. Runtime checks fall back to throwaway `@playwright/test` scripts in `node_modules/.cache/ds-verify/` (CONVENTIONS §8.1). Restarting Claude Code should clear it; try the MCP again at the start of Phase 2.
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
