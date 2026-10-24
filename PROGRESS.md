# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 1 (Engine core)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P1.10
- **Next action:** P1.10 E2E perf sanity (fps > 0, frame time reasonable via `__DS__.perf()`), CI check, then close Phase 1 (SESSION_PROTOCOL §6). Notes carried from Phase 0: `scripts/check-layers.ts` is already fully implemented with 12 unit tests (P0.5); `src/app/proof/` is throwaway, deleted once P1's renderer factory and demo scene replace it (the e2e smoke spec relies on `body[data-ready|data-backend]` until `__DS__` exists).
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-24, Phase 0 closed; owner decision on voice lines recorded (ADR-0009)

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | complete | `phase-00-done` |
| 1 | Engine core | in_progress | — |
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

Phase 1: Engine core. **Delegation plan:** all tasks inline (no subagents). The contracts (scheduler, bus, stores, renderer) are tightly coupled and small, so a brief would cost more than it saves.

- [x] **P1.1 Directory skeleton and layer enforcement.** `src/` layout from ARCHITECTURE §3 (only folders with real files) and path aliases; `scripts/check-layers.ts` complete with file:line reports. **AC:** violations fail `pnpm check` with a clear message; unit tests for layer mapping.
  - Done: the checker was already complete from P0.5 (12 tests); re-verified that a probe engine→app/game import fails with file:line. Biome per-folder `noRestrictedImports` rejected (an override replaces the global `three` ban; ARCHITECTURE §4). `src/` folders get created by the tasks that fill them (no empty placeholders).
- [x] **P1.2 Capabilities and renderer factory.** `engine/render/capabilities.ts` (WebGPU adapter probe with timeout, WebGL2, WASM, pointer lock, audio), `createRenderer` (§5.2), backend selection (flag > setting > auto), device-lost handling, "unsupported" screen. **AC:** unit tests for selection; both backends boot; `?renderer=webgl` forces fallback; simulated "no WebGPU" picks WebGL.
  - Done: `engine/render/{capabilities,backend,renderer}.ts` + 13 tests; `engine/core/flags.ts` (zod, pulled forward from P1.8) + 4 tests; `game/GameRoot.tsx` owns the Canvas; proof moved to `game/demo/`; Unsupported + DeviceLost screens with strings in `content/strings/en.ts`. Playwright MCP: WebGPU ✔, `?renderer=webgl` ✔, no-`navigator.gpu` → WebGL ✔, `?renderer=webgpu` without WebGPU → WebGL + warning ✔, no WASM → unsupported screen ✔, WebGL context loss → recreate, 2nd loss → device-lost screen ✔. E2E both ✔.
- [x] **P1.3 Scheduler and loop.** `engine/core/scheduler.ts` per §6 (phases, ordering, tickHz throttling + staggering, fixed-step accumulator max 4 substeps, dt clamp, enable/disable, dispose, perf marks) + R3F driver that owns rendering. **AC:** unit tests for ordering, throttling, accumulator, substep cap; demo scene runs through the scheduler.
  - Done: `engine/core/scheduler.ts` (17 tests: ordering, ties, throttle + stagger + hitch, accumulator, substep cap + dropped time, dt clamp, async init, mid-frame register/unregister, error isolation, pause, profiling) + `scheduler-react.tsx` (context, `SchedulerDriver` at priority 1), `SceneRenderer`, `PhysicsStepper` (`<Physics paused timeStep="vary">`, verified now instead of P2). Demo spin + Rapier drop run through it on WebGPU and WebGL, 0 errors.
- [x] **P1.4 Event bus.** `createEventBus<M>()` + `game/events.ts` skeleton. **AC:** unit tests (typed emit/on, unsubscribe, emit-during-emit safety, listener errors isolated and logged).
  - Done: `engine/core/events.ts` (copy-on-write lists, error isolation, nested-emit depth cap) + 9 tests; `engine/core/log.ts` (levels, namespaces, 500-entry ring, console mirror, `formatEntry`; pulled forward from P1.8) + 6 tests; `game/events.ts` skeleton (`GameEvents` empty until P2). All `console.*` calls in `src/` now go through `log`. Runtime: invalid flag logs `[flags] … ignored`. (Code landed in 6dc5579; its docs + PROGRESS update followed separately because a scripted doc edit failed after the commit step had already run.)
- [x] **P1.5 Stores.** Vanilla zustand `settings` (persisted to localStorage for now) and `flow` (state machine per §11 with guarded transitions). **AC:** unit tests for flow transitions/guards; settings round-trip.
  - Done: `game/stores/settings.store.ts` (lenient per-field zod schema with clamping, versioned localStorage file, throwing-storage safe) + 8 tests; `game/stores/flow.{ts,store.ts}` (pure transition table + store, settings return target) + 12 tests; tuning in `content/tuning/settings.ts`; `engine/render/quality.ts` tier list (P1.6 fills it in). `main.tsx` creates the settings store; backend selection now uses the saved renderer setting (verified in browser: auto → WebGPU, saved `webgl` → WebGL, `?renderer=webgpu` beats it).
- [x] **P1.6 Quality tiers.** `engine/render/quality.ts` (PRD §6.1), pixel ratio + render scale, heuristic default, `?quality=` override, change subscription. **AC:** runtime tier switch changes render scale without reload; unit tests for tier resolution.
  - Done: `engine/render/quality.ts` (PRD §6.1 presets + new `maxPixelRatio` row, heuristic detection, resolution, quality store) + 13 tests; `useDevicePixelRatio`; Canvas `dpr` from the active tier; `engine/debug/ds.ts` registry (`__DS__`, pulled forward from P1.8) with `quality.tier()/set()`. Verified with a Playwright script on a 2× context: live switching Low 0.67 → Medium 0.8 → High 1.5 → Ultra 2 on WebGPU and WebGL, auto = High on the M4 Pro, `?quality=low` pins against the setting, 0 errors.
- [x] **P1.7 TSL post pipeline spike → foundation.** §9.2 frame: scene pass → AgX + exposure → film grain → vignette, `PostEffect` interface, both backends. **AC:** screenshots on both renderers; per-effect debug toggles. Fundamental failure → STOP and ask the owner.
  - Done, spike passed (no blocker): `engine/render/post/{pipeline,grain,vignette}.ts` + `PostRenderer.tsx` replace `SceneRenderer`; two-stage graph (hdr → AgX + exposure uniform + sRGB → ldr), `RenderPipeline` (not the deprecated `PostProcessing`); game stack in `game/render/post.ts` with look values in `content/tuning/post.ts`. Screenshots on WebGPU and WebGL (all on / all off / vignette + exposure 2.5), toggles and exposure applied live, 0 errors; E2E both ✔. Per-effect toggles exist as `__DS__.post.toggle()`; the leva panel binding is part of P1.8.
- [x] **P1.8 Debug tooling and test hook.** `flags.ts` (zod), `log.ts` (levels, namespaces, ring buffer), stats-gl overlay, per-phase timing overlay, lazy leva bridge, `window.__DS__` (`ready`, `version`, `renderer()`, `perf()`, `state()`). **AC:** `?debug` shows overlays; `__DS__.perf()` returns real numbers; prod without `?debug` excludes leva. (Also bind the P1.7 post toggles/exposure into the panel.)
  - Done: `frame-stats.ts` (+4 tests), `panel.ts` registry (+2 tests), `overlay.ts`, `DebugTools.tsx` (perf/renderer/state hooks, profiling, lazy stats-gl with GPU timestamps, 4 Hz overlay), `DebugPanel.tsx` + `mount-panel.tsx` (leva in its own root: StrictMode clipped leva folders), `__APP_VERSION__`, `__DS__.ready`. Verified: dev `?debug` on WebGPU + WebGL (overlay, graphs incl. GPU 1.1 ms, leva Quality + Post folders, leva grain toggle removes grain from `post.active()`); prod build: no `__DS__` and only the entry chunk without `?debug`, `perf()` ≈ 60 fps / p95 17.6 ms / 6 calls with it; leva only in the `DebugPanel` chunk.
- [x] **P1.9 Boot, loading and error UI.** Boot screen (capabilities, content/photosensitivity warning), loading screen with progress, error boundary + fatal screen (log tail, reload), click-to-begin pointer lock, Esc → pause. Lazy-load the game chunk (Known Issues: initial JS budget). **AC:** forced error shows the fatal screen; pause/resume work; E2E covers boot → playing.
  - Done: `app/{Root,App,ErrorBoundary,fatal,pause-controls,useRenderSetup}`, Boot/Loading/Pause/Fatal screens (strings in `en.ts`), `game/loading.ts` weighted steps (+2 tests), `engine/render/Warmup.tsx` (compileAsync + 3 frames), `isInGame` (+1 test), fatal store (+2 tests), `__DS__.state()` providers and `crash()`. Game chunk lazy-loaded: **entry 101 KB gzip** (was 1.36 MB), GameRoot chunk 1.3 MB gzip. Fixed on the way: pausing without losing the lock left the pointer captured (now released whenever the flow leaves `playing`). E2E now builds in `--mode test` to `dist-test/`; new `boot.spec.ts` (boot → warning → playing → Esc pause (sim frozen) → resume; render/system/async crashes → fatal screen with log tail) + smoke on the new flow: 10/10 ✔ on webgl + webgpu.
- [~] **P1.10 E2E and close.** Smoke spec on `__DS__.ready` for both projects; perf sanity check. Close the phase. **AC:** tag `phase-01-done`.
  - E2E done: smoke waits on `__DS__.ready` and checks `__DS__.renderer().backend` (P1.9); new `perf.spec.ts` (fps > 0, mean < 250 ms, p95 < 500 ms, draw calls and triangles > 0; loose for CI's SwiftShader). 12/12 ✔ locally: WebGPU 61 fps / p95 23.8 ms, headless WebGL (SwiftShader) 16 fps / p95 91 ms. Next: close the phase.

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
_(empty: Phase 0 decisions are recorded in ADR-0006 (tooling outcome, TS 7, pnpm 11) and ADR-0008 (no `three` alias).)_

## Known Issues / Tech Debt
- Tooling (2026-10-24, P1.6): after an MCP reconnect, the Playwright MCP refused to launch ("Browser is already in use" for its profile): a stale server from before the reconnect still holds it. Not killed, in case another session owns it. Runtime checks fall back to throwaway `@playwright/test` scripts in `test-results/verify/` (new-headless Chromium, WebGPU + WebGL). Restarting Claude Code clears it.
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.

## Session Log (newest first)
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
