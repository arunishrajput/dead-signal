# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 0 (Pre-project setup)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P0.10 Close Phase 0
- **Next action:** P0.10: full verification, docs, session log, tag `phase-00-done`.
- **Waiting on user:** Nothing. (Optional: M0.5 user-level settings for smoother interruptions.)
- **Last updated:** 2026-10-24, Phase 0 session

## Phase Overview
| # | Phase | Status | Tag |
|---|---|---|---|
| 0 | Pre-project setup | in_progress | — |
| 1 | Engine core | not_started | — |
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

Phase 0: Pre-project setup. Sequential, no subagents (per BUILD_PLAN).
- [x] P0.1 Toolchain verification: all tools present; toktx installed by the owner from the official .pkg (M0.2; Homebrew dropped the `ktx-software` formula). See Environment.
- [x] P0.2 Git init and hygiene: `main` branch, `.gitignore`/`.gitattributes`/`.editorconfig`/`.nvmrc` (26); initial commit holds all planning docs + `.claude` config (settings.local.json ignored).
- [x] P0.3 GitHub repo: https://github.com/arunishrajput/dead-signal created PRIVATE (owner approved), default branch `main`, `origin` tracking set, push works.
- [x] P0.4 Scaffold and dependency pinning: hand-written package.json/vite/tsconfig (app+node split)/index.html/main.tsx/App.tsx; latest stable deps pinned exact; `pnpm peers check` clean; one three@0.186.1; dev server and `vite build` work. Biome pinned 2.6.2 (2.6.3 is under pnpm 11's 1-day release-age gate). Versions in ARCHITECTURE §2 + ADR-0006.
- [x] P0.5 Quality tooling: Biome 2.6.2 (recommended + CONVENTIONS rules, Markdown formatting off), scripts typecheck/lint/format/check:layers/test/test:watch/test:e2e/check; `scripts/check-layers.ts` enforces the ARCHITECTURE §4 matrix (12 unit tests). `pnpm check` green; a deliberate engine→app import fails it. TS 7.0.2 kept (ADR-0006).
- [x] P0.7 Toolchain-proof scene (done before P0.6: the smoke test asserts its canvas): `src/app/proof/` (throwaway). Async WebGPURenderer factory honouring `?renderer=webgl`, `extend(three/webgpu)`, TSL `oscSine(time)` colour cube, Rapier box falling onto a slab, PCF shadows, backend label + `body[data-backend|data-ready]`. Playwright MCP: WebGPU ✔ and WebGL2 ✔ screenshots, 0 console errors (2 library warnings, see Known Issues). **Planned `three`→`three/webgpu` alias dropped:** it breaks three-stdlib; the shared `three.core.js` already gives one instance (ADR-0008, +85 KB gzip measured); Biome now forbids bare `three` imports.
- [x] P0.6 Test harness: vitest.config.ts (node env; src + scripts tests; check-layers suite = the sample tests), playwright.config.ts (build+preview :4173; `webgl` project CI-safe, `webgpu` project via new-headless `channel: 'chromium'`, skips on CI/no adapter), `tests/e2e/smoke.spec.ts` (ready flag, canvas visible, right backend, zero console errors), `tsconfig.e2e.json`. `pnpm test` ✔, `pnpm test:e2e` ✔ both projects (webgpu really runs WebGPU on the M4 Pro).
- [x] P0.8 CI: `.github/workflows/ci.yml` (push main + PRs, concurrency cancel, pnpm/action-setup@v6, setup-node@v7 from .nvmrc + pnpm cache, frozen install, check, build, headless-shell Playwright, e2e webgl, report artifact on failure). First run green in 55 s: https://github.com/arunishrajput/dead-signal/actions/runs/40105594384 (CI resolves Node 26.12.1).
- [x] P0.9 Claude workflow verification: `scripts/claude/session-context.sh` in the real repo prints Status, open tasks, subagents and git (branch, recent commits) with no warnings; `.claude/settings.json` parses (`jq .`); CLAUDE.md commands marked ✔ (plus `check:layers`, `test:watch`, the bare-`three` rule); MANUAL_SETUP: M0.2 ✅ (toktx/ktx v4.4.2 verified), M0.4 ✅ (hook ran this session).
- [~] P0.10 Close Phase 0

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
- Planning-session observations (2026-10-24): macOS on an Apple M4 Pro · Node 26.8.2 · pnpm 11.21.0 · git 2.54 (user and email set, `init.defaultBranch=main`) · gh 2.98, logged in as `arunishrajput` (repo and workflow scopes) · ffmpeg present · Homebrew 7 · **toktx missing** · Blender missing (optional) · git-lfs not installed (not needed) · Playwright MCP connected.

## Decisions This Phase
_(Link ADRs or note small decisions here; move durable ones to `docs/adr/`.)_
- P0.4: pnpm 11 config lives in `pnpm-workspace.yaml` (no `.npmrc`); keep the default 1-day `minimumReleaseAge` (recorded in ADR-0006).
- P0.4: task order P0.7 before P0.6 (smoke test needs the scene's canvas).
- P0.7: no `three` alias (ADR-0008). Our code imports `three/webgpu` only, enforced by Biome `noRestrictedImports`.
- Planning session (locked by owner): WebGPU-first with WebGL2 fallback (ADR-0001) · rural-India setting with a strong premise (GDD) · procedural + CC0 assets (ADR-0004) · private GitHub repo `dead-signal` (ADR-0005).

## Known Issues / Tech Debt
- Two console **warnings** from libraries, harmless and not fixable on our side yet: `THREE.Clock: This module has been deprecated` (R3F 9.8.2 creates a Clock internally) and `using deprecated parameters for the initialization function` (rapier3d-compat 0.19.2's wasm-bindgen `init()`, called by @react-three/rapier 2.2.0). Recheck when R3F or rapier update.
- Production bundle is one 4.1 MB chunk (1.36 MB gzip), over the PRD §6 initial-JS budget (1.2 MB gzip) because P0 has no code-splitting. P1.9's boot flow must lazy-load the game chunk; Rapier's inlined WASM and three/webgpu are the big parts.

## Session Log (newest first)
### 2026-10-24: Planning session (before Phase 0)
- Wrote CLAUDE.md, PROGRESS.md, README.md, docs (PRD, GDD, ARCHITECTURE, BUILD_PLAN, SESSION_PROTOCOL, CONVENTIONS, ASSETS, MANUAL_SETUP), ADRs 0001–0006, the `.claude` config (settings + SessionStart hook, `next-phase` and `checkpoint` skills, `task-worker` agent, brief template) and `scripts/claude/session-context.sh`.
- No git repository yet, by design: Phase 0 initializes it and commits these files.
- **Stopped at:** docs complete. **Next:** owner runs `/clear`, then says "Start the next phase".
