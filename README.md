# DEAD SIGNAL
### आधी रात का प्रसारण · *The Midnight Broadcast*

A browser-based, open-world, first-person **psychological horror** game.

**▶ Play it: https://dead-signal-v1.pages.dev**: free, in the browser, nothing to install.

> Monsoon, 1997. Kalaghat, a hill town in India whose people vanished in a single night in 1986. Its relay tower has had no power for eleven years, and it still broadcasts at midnight. Every night it reads a list of names. Everyone named disappears within a week.
> Last night it read yours. In your dead mother's voice.

- **Play:** desktop Chrome, Edge or Safari (WebGPU); Firefox and any WebGL2 browser through the fallback. Keyboard and mouse (a gamepad works too). Best with headphones, in the dark.
- **Built with:** React · three.js WebGPU + TSL · React Three Fiber · Rapier · TypeScript · Vite.
- **Status:** **1.0.0**, released 2026-12-11: the whole story (the Prologue, five nights, three endings and a secret one). What's in it: [`CHANGELOG.md`](CHANGELOG.md). Once played, it also works offline; a new version is offered on the title screen.

---

## How to play
Choose **नया खेल · New Game** on the radio dial. The story starts at dusk, where your jeep dies at a landslide barricade on the old highway; each night builds to midnight's broadcast. The game saves itself as you go; the roadside shrines (Deep Sthaan) are save points too.

| Do | Keys | Gamepad |
|---|---|---|
| Walk, look | **W A S D** (or arrows), mouse | left stick, right stick |
| Sprint, crouch, jump | **Shift**, **C**, **Space** | left stick click, B, A |
| Use, pick up, hide | **left click** | X |
| Torch on/off · focus the beam | **F** · hold **right click** | Y · LT |
| Raise the radio · tune · antenna | **X** · mouse wheel · hold **R** | RB · d-pad · RT |
| Cover your ears | **V** | LB |
| Jhola (bag) · map · diary · watch | **Tab** · **M** · **J** · **T** | Back (jhola), right stick click (watch) |
| Lean | **Q** / **E** | d-pad left / right |
| Pause, settings | **Esc** | Start |

Every key can be changed in **Settings → Controls**. Settings also has subtitles (on by default), reduce motion, a photosensitivity mode, colour-blind glyphs, field of view and graphics quality.

**Performance:** on an Apple M4 Pro it runs at 60 frames a second at 1920×1080 on every quality tier; first load about 9 s, later loads about 4 s (`docs/PERF_LOG.md`). Older or integrated GPUs should pick Low or Medium (the game benchmarks your machine on first run).

---

## Run it locally
```bash
pnpm install
pnpm dev            # http://localhost:5173  (?debug for dev overlays, ?renderer=webgl to force the fallback)
pnpm check          # typecheck + lint + layer rules + unit tests
pnpm test:e2e       # Playwright end-to-end tests (both renderers locally)
pnpm test:perf      # the perf route at 1920×1080 (see CLAUDE.md for its options)
pnpm build && pnpm preview   # the production build at http://localhost:4173
pnpm site:deploy    # build, inspect and upload to Cloudflare Pages (the token in .env.local; ADR-0026)
```
Useful URL flags: `?quality=low|medium|high|ultra` and `?renderer=webgpu|webgl` in any build; `?spawn=<place>` (e.g. `bazaar`, `dhaba`, `relay-station`), `?time=HH:MM`, `?weather=clear|rain|storm|fog-bank` and `?nocreatures` in `pnpm dev`, or with `?debug` in a release build. The full list is in `CLAUDE.md`.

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
| `CHANGELOG.md` | What each release contains |
| `LICENSE`, `LICENSES/` | MIT for the code; CC BY 4.0 for the content; the fonts' OFL notices |
| `docs/POSTMORTEM.md` | What went well and badly building 1.0, and what to keep |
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

## License
Dead Signal is open source:
- **Code:** [MIT](LICENSE).
- **The game's own content** (its story and writing, the voice lines, and the models, textures and sounds made for it): [CC BY 4.0](LICENSES/CC-BY-4.0.txt). Reuse and remix it, commercially too, as long as you credit *Dead Signal by Arunish Rajput*.

[`LICENSES/README.md`](LICENSES/README.md) maps which files are under which license.

## Credits
All third-party assets are CC0 or compatibly licensed and listed in `public/credits.json` (generated) and the in-game Credits screen. The fonts are under the SIL Open Font License 1.1 (notices in [`LICENSES/fonts/`](LICENSES/fonts/)). The open-source libraries that ship in the game, with their full license texts, are in `third-party-licenses.txt`, which every build writes beside `index.html` (the Credits link to it).
