# PROGRESS: Dead Signal

> Live project state. Claude updates this file **in the same commit** as the work it describes.
> Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (see Waiting on user) · `[-]` dropped (give the reason)

## Status
- **Current phase:** 0 (Pre-project setup)
- **Phase status:** in_progress  <!-- not_started | in_progress | blocked | complete -->
- **Current task:** P0.7 Toolchain-proof scene
- **Next action:** P0.7: R3F Canvas with async WebGPURenderer (`?renderer=`), TSL cube, Rapier falling box, backend label; verify both renderers via Playwright MCP.
- **Waiting on user:** M0.2 KTX-Software: the installer `~/Downloads/KTX-Software-4.4.2-Darwin-arm64.pkg` was opened for the owner to click through (see `docs/MANUAL_SETUP.md` § M0.2). Not needed until Phase 3.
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
- [x] P0.1 Toolchain verification: all tools present except toktx (owner installing the official .pkg, M0.2; Homebrew dropped the `ktx-software` formula). See Environment.
- [x] P0.2 Git init and hygiene: `main` branch, `.gitignore`/`.gitattributes`/`.editorconfig`/`.nvmrc` (26); initial commit holds all planning docs + `.claude` config (settings.local.json ignored).
- [x] P0.3 GitHub repo: https://github.com/arunishrajput/dead-signal created PRIVATE (owner approved), default branch `main`, `origin` tracking set, push works.
- [x] P0.4 Scaffold and dependency pinning: hand-written package.json/vite/tsconfig (app+node split)/index.html/main.tsx/App.tsx; latest stable deps pinned exact; `pnpm peers check` clean; one three@0.186.1; dev server and `vite build` work. Biome pinned 2.6.2 (2.6.3 is under pnpm 11's 1-day release-age gate). Versions in ARCHITECTURE §2 + ADR-0006.
- [x] P0.5 Quality tooling: Biome 2.6.2 (recommended + CONVENTIONS rules, Markdown formatting off), scripts typecheck/lint/format/check:layers/test/test:watch/test:e2e/check; `scripts/check-layers.ts` enforces the ARCHITECTURE §4 matrix (12 unit tests). `pnpm check` green; a deliberate engine→app import fails it. TS 7.0.2 kept (ADR-0006).
- [~] P0.7 Toolchain-proof scene (done before P0.6: the smoke test asserts the canvas this task creates)
- [ ] P0.6 Test harness
- [ ] P0.8 CI
- [ ] P0.9 Claude workflow verification
- [ ] P0.10 Close Phase 0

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
| toktx / ktx (KTX-Software) | ⏳ missing. Homebrew has no `ktx-software` formula or cask any more; the official signed + notarized `KTX-Software-4.4.2-Darwin-arm64.pkg` (v4.4.2, latest release) was downloaded to `~/Downloads` and opened for the owner (M0.2) |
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
- Planning session (locked by owner): WebGPU-first with WebGL2 fallback (ADR-0001) · rural-India setting with a strong premise (GDD) · procedural + CC0 assets (ADR-0004) · private GitHub repo `dead-signal` (ADR-0005).

## Known Issues / Tech Debt
_(none)_

## Session Log (newest first)
### 2026-10-24: Planning session (before Phase 0)
- Wrote CLAUDE.md, PROGRESS.md, README.md, docs (PRD, GDD, ARCHITECTURE, BUILD_PLAN, SESSION_PROTOCOL, CONVENTIONS, ASSETS, MANUAL_SETUP), ADRs 0001–0006, the `.claude` config (settings + SessionStart hook, `next-phase` and `checkpoint` skills, `task-worker` agent, brief template) and `scripts/claude/session-context.sh`.
- No git repository yet, by design: Phase 0 initializes it and commits these files.
- **Stopped at:** docs complete. **Next:** owner runs `/clear`, then says "Start the next phase".
