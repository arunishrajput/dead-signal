# DEAD SIGNAL: Claude Code project instructions

Browser-based, open-world, first-person **psychological horror** game. Monsoon 1997, Kalaghat, a fictional hill town in India whose people vanished in a single night in 1986. The dead relay tower still broadcasts at midnight.
**Claude Code is the only developer.** The owner (solo, non-coding) plays builds, reviews, and does manual steps when asked.
Work runs **one phase per session** (`docs/BUILD_PLAN.md`). All live state lives in **`PROGRESS.md`**.
**Development is closed (2026-12-11, the owner) at v1.0.0**, which is live at https://dead-signal-v1.pages.dev. Start no new phase or work on a session trigger. Tell the owner the project is closed and ask whether they want to reopen it. PROGRESS → Next action says how to reopen it.

## Session protocol (MANDATORY)
Triggers: "Start the next phase", "next phase", "continue", "resume", `/next-phase`. Full procedure: **`docs/SESSION_PROTOCOL.md`**.
1. **Orient.** Read the SessionStart hook output (or run `bash scripts/claude/session-context.sh`), then all of `PROGRESS.md`.
2. **Recover before anything new.** Phase `in_progress` means you are *resuming*. Dirty tree: inspect the diff and finish the `[~]` task. Unfinished briefs or worktrees: SESSION_PROTOCOL §5.6. Unpushed commits: push. Red `pnpm check`: fix it first. Waiting on user: verify the manual step is done.
3. **Load context narrowly.** The phase section of `docs/BUILD_PLAN.md`, plus only the docs it lists under **Read first**.
4. **Start the phase.** Copy its tasks into PROGRESS → Current Phase, set `in_progress`, commit `chore(progress): start phase N`, push.
5. **Task loop.** Mark `[~]`, implement, verify against the DoD, mark `[x]` with a one-line note. **One commit** (code + PROGRESS.md), then `git push`.
6. **Close the phase.** Full verification, update docs, Session Log entry, set phase `complete` and point Next action at phase N+1, commit, `git tag phase-NN-done`, `git push --follow-tags`. Then tell the user: *"Phase N complete. Run `/clear`, then say: Start the next phase."*
- **Never start phase N+1 in the same session** as phase N. Never end a turn with uncommitted work you intend to keep. Use `/checkpoint` (skill) for a planned stop.
- Requests outside the plan: do them, record them in PROGRESS, and update BUILD_PLAN/ADRs if they change scope or architecture.

## Stack (versions pinned in `package.json`; table in `docs/ARCHITECTURE.md` §2)
React 19 · three.js WebGPURenderer (`three/webgpu`, auto WebGL2 fallback) + **TSL** · @react-three/fiber 9 · drei (WebGPU-safe parts only) · @react-three/rapier 2 · zustand 5 (vanilla stores) · zod 4 · idb-keyval · recast-navigation · stats-gl · leva (dev) · Vite 8 · TypeScript (strict) · Biome · Vitest · Playwright · pnpm.

## Commands (✔ = verified; P0.9)
`pnpm dev` ✔ · `pnpm build` ✔ (relative base; sourcemaps to `dist-sourcemaps/`, never deployed; ADR-0026) · `pnpm build:inspect` ✔ (P19.1: checks `dist/` before a deploy: no maps served, debug libraries only on demand, initial JS, hosting limits, every asset URL's `?v=` hash, version, no secrets) · `pnpm site:dev` ✔ (P19.2: serves `dist/` as Cloudflare Pages does, `public/_headers` and the CSP included, on :8788) · `pnpm site:check` / `site:create` / `site:deploy [--preview <name>]` (P19.2: the website by direct upload with wrangler; production needs a clean tree; builds and inspects first; the token from `.env.local`, M19.1) · `pnpm preview` ✔ · `pnpm typecheck` ✔ · `pnpm lint` ✔ (`biome check`) · `pnpm format` ✔ (`biome check --write`) · `pnpm check:layers` ✔ · `pnpm test` ✔ · `pnpm test:watch` ✔ · `pnpm test:e2e` ✔ (`--project=webgl` for CI, on the GPU locally via new-headless Chromium with 2 workers; `webgpu` local only; builds `--mode test` into `dist-test/`, so `window.__DS__` exists without `?debug`; `vite preview` sends `public/_headers`' CSP; service workers blocked except in `offline.spec.ts`, P19) · `pnpm test:deployed` ✔ (P19.5: smoke, boot, title, offline and story-skeleton against `DEPLOYED_URL`, the release build with `?debug` added; dry-run against `pnpm site:dev`'s http://localhost:8788) · `pnpm test:perf` ✔ (the perf route alone at 1920×1080, both renderers, local only; `PERF_TIERS=low,medium,high,ultra` for every tier, High by default; `PERF_WEATHER=storm` flies it in that weather at 22:00; `PERF_LEVEL=slice` in the vertical slice; `PERF_UNCAPPED=1` with vsync off for real frame times; writes `test-results/perf.json`; results in `docs/PERF_LOG.md`) · `pnpm perf:post [--renderer …] [--quality …] [--at x,z,yaw,pitch] [--features rain,particles]` ✔ (each post effect's cost, frames uncapped at 1920×1080 against a running dev server; P8.1) · `pnpm playtest:night [--minutes 10] [--renderer webgl] [--time 21:00] [--night 1]` ✔ (P14.9: a scripted night walk; `--night` picks the chapter, P15.4 from the dhaba with the Horror Director live, logging pacing, tension, fear and every Director decision; writes `test-results/playtest-night-walk.json`; against a running dev server) · `pnpm perf:browsers` ✔ (Playwright WebKit/Firefox/Chromium smoke check against a running dev server, P8.8; `BROWSERS=webkit,…`) · `pnpm perf:pois` ✔ (P18.1: every POI's markers × tier × renderer, 22:00 in a storm, a 360° turn each: p95, draws, triangles, memory) · `pnpm test:soak` ✔ (P18.2: the 30-minute streaming soak, heap and GPU memory within ±10%; `SOAK_MINUTES`) · `pnpm perf:load [--url …] [--renderers …]` ✔ (P18.3: time to title and to Click to begin on a fresh profile at 50 Mbps, then warm, with each loading step's time and the longest frames; against a running production build, `pnpm build && pnpm preview`) · `pnpm perf:control` ✔ (P18.8: a blank page drawing one WebGPU shader at the game's GPU load, 3 × 168 s, its trains of frames over 50 ms; trains there are the machine's, not the game's; `CONTROL_LOAD`, `CONTROL_SECONDS`, `CONTROL_RUNS`) · **`pnpm check`** ✔ (typecheck + lint + layer check + unit tests) · `pnpm assets:validate` ✔ · `pnpm assets:fetch [--only id,…] [--force]` ✔ · `pnpm assets:build [--only id,…] [--force]` ✔ · `pnpm world:preview [--region …] [--labels m]` ✔ (terrain relief PNG + road grades; P4.2) · `pnpm vo:generate [--only line:a,…] [--dry-run] [--env-file p] [--force]` (`--dry-run` ✔; a real run waits on M15.1, the ElevenLabs invoice; P15.8a: voice lines from ElevenLabs `eleven_v4`, take cache, `--dry-run` with cost and quota; ADR-0009) · `pnpm vo:process [--only …]` (proven on a stand-in tone; trim, loudness, into the asset build as `vo/<slug>`) · · `node scripts/audio/decode-check.ts` ✔ (both audio containers encoded as the build does, decoded in Playwright's Chromium/WebKit/Firefox; P9.9a, ADR-0004)
Our code imports `three/webgpu`, never bare `three` (ADR-0008; Biome enforces it).
URL flags (all parsed and validated since P1; `?debug`, `?renderer`, `?quality`, `?level` (`world`, the streamed open world and the default since P4; `greybox`, the movement test level; `assets`, the P3 asset viewer; `materials`, the TSL material balls; `kit`, the P10.1 building-kit showcase; `slice`, the P8.6 vertical slice: the Atmospheric Walk), `?spawn` (any level marker; in the world one per POI, e.g. `?spawn=bazaar`) `?seed` (the world's seed), `?time` (a debug start: that time of day on Night 1, P6; without `?time` and `?spawn` a new game starts the story, the Prologue at night 0 at the barricade, P16.1), `?weather` (holds a weather state: `clear`, `overcast`, `drizzle`, `rain`, `storm`, `fog-bank`; P7) and `?nocreatures` (no Horror Director: no spawns, no scares; P14.2b) act so far (a release build honours `?level`, `?spawn`, `?time`, `?weather`, `?seed` and `?nocreatures` only with `?debug`, P19.1), the rest take effect in the phases that add those systems): `?debug` (overlays, leva panel, debug log level) `?renderer=webgpu|webgl` `?quality=low|medium|high|ultra` (pins the tier: no first-run benchmark or dynamic resolution, P8.4) `?level=<id>` `?spawn=<poi>` `?time=HH:MM` `?weather=<state>` `?seed=<n>` `?nocreatures` `?skipintro`

## Architecture rules (hard)
- **Layers:** `src/app` (shell, screens), `src/ui` (React DOM HUD/menus), `src/engine` (game-agnostic), `src/game` (game systems + R3F components), `src/content` (pure data + zod schemas), `src/workers`. **`engine` never imports `game`/`content`/`ui`/`app`.** `content` imports only zod and types. This is enforced by `pnpm check`.
- **Per-frame logic runs in systems registered with the engine Scheduler.** No ad-hoc `useFrame` gameplay. Hot data (transforms, velocities, perception) lives in mutable objects owned by systems, **never** in React state or zustand. The UI reads throttled snapshots (≤10 Hz).
- **No allocations in hot loops.** Reuse module-scope scratch objects. **Dispose** geometries, materials, textures and colliders on unmount or unload.
- **WebGPU-first:** every custom material is a TSL node material. **No** `ShaderMaterial`, GLSL, `onBeforeCompile`, or pmndrs `postprocessing`. Post goes through three's TSL pipeline. **Every feature must also work with `?renderer=webgl`.**
- Cross-system communication goes through the **typed event bus**. Direct imports between game systems are only allowed for read-only queries.
- Anything persistent implements a **`SaveSlice`** (versioned zod schema + migrations).
- Content (items, POIs, quests, scares, tuning numbers, strings) is **data in `src/content`**, validated by zod. No magic numbers in systems.
- Debug and test hooks (`?debug`, `window.__DS__`) are compiled into dev/test builds only, or enabled by `?debug`.

## Definition of Done (every task)
1. `pnpm check` passes. New pure logic has unit tests.
2. Visual or runtime features are verified in a real browser: Playwright MCP screenshot, console free of errors, on **both** renderers when rendering changed.
3. No regression against the performance budgets in `docs/PRD.md` §6 (check the `?debug` overlay; perf E2E when relevant).
4. Docs updated when a contract or the architecture changed; an ADR for significant decisions (`docs/adr/`).
5. `PROGRESS.md` updated **in the same commit**.

## Subagents
Use them for large, separable or research-heavy tasks to save context. **Brief first** (`.claude/briefs/_TEMPLATE.md`), then commit and push the brief, add a row to PROGRESS → Active Subagents, and use `subagent_type: "task-worker"`. **Sequential by default.** Parallel (≤3) only with disjoint file ownership and `isolation: "worktree"`. Dependency changes and PROGRESS.md belong to the orchestrator only. Details: SESSION_PROTOCOL §5.

## Manual steps and blockers
If the owner must do something (an account, a download, a sudo install, a creative decision), write numbered click-by-click steps in `docs/MANUAL_SETUP.md`, add the item to PROGRESS → Waiting on user, keep working on unblocked tasks, and lead your final message with it. Never fake, stub over or silently skip a blocked step.

## Git
Trunk `main`. One commit per task: `type(scope): subject [PN.k]` (types: feat, fix, refactor, perf, test, docs, chore, build, ci, wip). Tag `phase-NN-done` at the end of each phase. **Never** force-push, `reset --hard`, rewrite pushed history, or commit secrets, `assets-src/` or `node_modules/`.
**The repository is public and open source** (since 2026-12-11; ADR-0027: code MIT, the game's own content CC BY 4.0, map in `LICENSES/README.md`), so everything pushed is published at once.
**Secrets** live only in `.env.local` (gitignored, documented in `.env.example`): currently `ELEVENLABS_API_KEY` (ADR-0009) and `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` (the site's deploys, ADR-0026), used by `scripts/` only. Never `VITE_`-prefix a secret (Vite ships those to the browser), never print one, and never pass one on a command line.

## Docs index
| Doc | Use it for |
|---|---|
| `PROGRESS.md` | Live state: where we are, what's next, the session log |
| `docs/SESSION_PROTOCOL.md` | Start/resume/recover/subagent/close procedures |
| `docs/BUILD_PLAN.md` | Phases 0–19: tasks, acceptance criteria, Read first |
| `docs/PRD.md` | Requirements, browser matrix, **performance budgets** |
| `docs/GDD.md` | Story, world, mechanics, creatures, horror design, tuning |
| `docs/ARCHITECTURE.md` | Structure, runtime model, contracts, recipes |
| `docs/CONVENTIONS.md` | Code style, R3F/TSL rules, testing, commits |
| `docs/ASSETS.md` | Asset pipeline, licenses, budgets, credits |
| `docs/MANUAL_SETUP.md` | Step-by-step tasks for the human owner |
| `docs/adr/` | Architecture Decision Records |
