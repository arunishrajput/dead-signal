# DEAD SIGNAL
### आधी रात का प्रसारण · *The Midnight Broadcast*

A browser-based, open-world, first-person **psychological horror** game.

> Monsoon, 1997. Kalaghat, a hill town in India whose people vanished in a single night in 1986. Its relay tower has had no power for eleven years, and it still broadcasts at midnight. Every night it reads a list of names. Everyone named disappears within a week.
> Last night it read yours. In your dead mother's voice.

- **Play:** desktop Chrome, Edge or Safari (WebGPU), any WebGL2 browser as a fallback. Keyboard and mouse.
- **Built with:** React · three.js WebGPU + TSL · React Three Fiber · Rapier · TypeScript · Vite.
- **Status:** in development. See [`PROGRESS.md`](PROGRESS.md).

---

## Run it locally (available after Phase 0)
```bash
pnpm install
pnpm dev            # http://localhost:5173  (?debug for dev overlays, ?renderer=webgl to force fallback)
pnpm check          # typecheck + lint + layer rules + unit tests
pnpm test:e2e       # Playwright end-to-end tests
pnpm build && pnpm preview
```

---

## Working with Claude Code (owner guide)
This project is built **entirely by Claude Code**, one phase per session. Phases are listed in [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md).

### The normal loop
1. Open a terminal in this folder and run `claude` (or `claude --permission-mode acceptEdits` for fewer prompts).
2. Type **`Start the next phase`** (or `/next-phase`).
3. Claude reads `PROGRESS.md`, catches up, builds the phase, commits and pushes after every task, then tags the phase.
4. When Claude says the phase is complete, type **`/clear`**, then **`Start the next phase`** again.

### If something needs you
Claude puts it at the **top** of its final message and in [`docs/MANUAL_SETUP.md`](docs/MANUAL_SETUP.md) with click-by-click steps. Do them whenever convenient. Claude checks them next session.

### If Claude stops unexpectedly (rate limit, crash, closed terminal)
Nothing is lost: every finished task is already committed and pushed, and unfinished work is still on disk. Either:
- run **`claude --continue`** to resume the same conversation, or
- start fresh: **`/clear`**, then **`Start the next phase`**. Claude detects the interrupted task (or subagent) and resumes it.

Tip: enable auto-continue at usage limits (see MANUAL_SETUP M0.5).

### If you need to stop mid-phase
Type **`/checkpoint`**. Claude saves state, commits and pushes, and tells you what to say next time.

### Want to change something?
Just say it ("make the Chudail faster", "add a level where…"). Claude updates the plan and progress files and keeps going.

---

## Repository map
| Path | What |
|---|---|
| `CLAUDE.md` | Instructions Claude loads every session |
| `PROGRESS.md` | Live status, task checklist, session log |
| `docs/PRD.md` | Product requirements and performance budgets |
| `docs/GDD.md` | Story, world, mechanics, creatures, horror design |
| `docs/ARCHITECTURE.md` | Code structure and technical design |
| `docs/BUILD_PLAN.md` | Phases 0–19 with tasks and acceptance criteria |
| `docs/SESSION_PROTOCOL.md` | How sessions start, resume, delegate and close |
| `docs/CONVENTIONS.md` | Coding standards |
| `docs/ASSETS.md` | Asset pipeline and licensing |
| `docs/MANUAL_SETUP.md` | Steps only the owner can do |
| `docs/adr/` | Architecture decision records |
| `.claude/` | Claude Code settings, hook, skills (`/next-phase`, `/checkpoint`), the subagent definition, briefs |

## Credits and licenses
All third-party assets are CC0 or compatibly licensed and listed in `public/credits.json` (generated) and the in-game Credits screen. Code: all rights reserved (private project).
