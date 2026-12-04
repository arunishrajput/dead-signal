---
id: P18-T6-review
task: P18.6
status: done
mode: parallel       # two read-only reviewers at once; no worktree (they write nothing but their report)
branch: "-"
created: 2026-12-04
---

# Brief: the bug bash's two read-only reviews (code, web performance)

## Goal
Before 1.0, two independent reviews of the key modules find the bugs and performance problems a
player would hit: lost or corrupted saves, a story that can't continue (a soft lock), crashes, leaks,
stalls, load-time waste. Each reviewer returns a ranked list of findings with severity
(critical / high / medium / low), the file and line, a concrete failure scenario and a suggested
fix. The orchestrator triages and fixes critical and high (PROGRESS P18.6).

## Read first
- `CLAUDE.md` (the architecture rules: layers, systems, no hot-loop allocations, disposal, TSL only, both renderers)
- `docs/ARCHITECTURE.md` (skim the contents; read the sections of the modules you review)
- `docs/PRD.md` §6 (budgets, persistence, stability)

## Files owned
**None. Read-only: do not create, modify or delete any file, do not run git commands that change
state, do not start dev servers or browsers.** Running `pnpm test`, `pnpm typecheck`, `grep`, `cat`
is fine.

## Scope
### Reviewer 1: `agent-skills:code-reviewer` (correctness, robustness)
- Persistence: `src/engine/save/`, every `SaveSlice` (`grep -rn "SaveSlice" src`), `src/game/stores/flow.ts`, `src/app/App.tsx` (sessions, restore, device loss, quarantine).
- Story flow: `src/game/narrative/` (chapters, sequences, triggers, flags, objectives, riddles, endings, broadcast), soft locks: a load mid-sequence, a death mid-scene, a skipped scene, a retry.
- Lifecycles: `src/game/world/WorldBuildings.tsx`, `buildings-streamer.ts`, `src/game/ai/Creatures.tsx`, `src/game/ai/creature-runtime.ts`, `src/game/ai/director/`: disposal on unmount and unload, listeners and systems unregistered, timers cleared.
- Audio: `src/engine/audio/` (the voice system's decode-on-demand and release, `SoundBank.release`), suspend/resume.
- Input and UI state: `src/engine/input/`, `src/ui/settings/` (rebinding edge cases: duplicate keys, unbinding, a reserved key), pointer lock loss.

### Reviewer 2: `agent-skills:web-performance-auditor` (load, runtime, memory)
- Loading: `vite.config.ts` (chunks), `src/app/` (what the title loads vs the game), the asset loader and preload groups (`src/game/assets/`, `assets/manifest.json` groups), workers (`src/workers/`), WASM init.
- Per frame: systems registered with the scheduler (`grep -rn "scheduler.register" src`): allocations in `update` (closures, arrays, `new Vector3`, spreads, `map`/`filter` in hot paths), work that could be throttled (`tickHz`), React state set per frame.
- GPU: `src/engine/render/` (post pipeline, Warmup, quality tiers), shadows, lights, materials shared vs per instance (three compiles a program per material instance with distinct graphs).
- Memory: textures/geometries created and never disposed, caches without bounds, event listeners on window/document never removed.

## Output (your final message, not a file)
A Markdown list, most severe first, each item:
`[severity] path:line — the defect in one sentence. Scenario: <inputs/state → what the player sees>. Fix: <one or two sentences>.`
Only report what you verified by reading the code (quote the line if it helps). No style nits, no
"consider" items without a concrete consequence. Cap at 25 items. Say which areas you covered and
which you didn't get to.

## Out of scope
Editing anything; content and tuning opinions (scare timing, difficulty, look); the known issues
already listed in `PROGRESS.md` → Known Issues (read them first and don't repeat them).

## Resume Log
- 2026-12-04 created by orchestrator; both reviewers spawned in parallel, read-only.
- 2026-12-04 both reports in (each stopped once on the usage limit, resumed); triage and fixes in PROGRESS P18.6 (668993a, 2232ca1).
