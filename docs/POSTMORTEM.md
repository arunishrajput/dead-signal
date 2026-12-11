# Dead Signal 1.0: postmortem

Written at the close of Phase 19, 2026-12-11, the day v1.0.0 went live at **https://dead-signal-v1.pages.dev** ([release](https://github.com/arunishrajput/dead-signal/releases/tag/v1.0.0)). It covers the whole project: planning on 2026-10-24 to release seven weeks later, built by Claude Code alone in one-phase sessions, with the owner playing, deciding and doing the manual steps. The evidence for each point is in `PROGRESS.md`'s Session Log and Known Issues, `docs/PERF_LOG.md` and the ADRs.

## What shipped
An open-world, first-person psychological horror game that runs in a desktop browser:
- A streamed hill town with its bazaar, cinema, exchange, clinic, haveli, cremation ghat, river and relay station.
- A Prologue and five nights, each building to the Midnight Broadcast.
- Three endings and a secret one.
- Five kinds of creature, paced by a Horror Director.
- Fear modelled as a heartbeat.
- Voiced dialogue in Hindi and Hinglish.
- Weather and a sky that follows the time of day.
- An offline cache.

It runs WebGPU-first with an automatic WebGL2 fallback. `CHANGELOG.md` lists everything.

| At 1.0 | |
|---|---|
| Calendar time | 48 days (2026-10-24 → 2026-12-11), 20 phases (0–19) |
| Commits | 614 on `main`, one per task; a tag per phase |
| Code | ~116k lines of TypeScript in `src/` (tests and generated files excluded), ~5k in `scripts/` |
| Tests | 2,073 unit tests (247 files); 85 Playwright specs on two renderers, plus the perf route, the POI sweep, the soak, load-time and browser checks |
| Decisions | 26 ADRs |
| Delegation | 32 briefs to worktree subagents (P16–P17's places in parallel, at most 3) |
| Assets | 501 runtime files (~49 MB): CC0 models, textures, skies, sounds and fonts through a committed pipeline; 244 voice lines from ElevenLabs |
| Performance (M4 Pro, 1080p) | 60 fps on every tier, both renderers (the route's paired p95 16.7 ms); cold load 8.6 s, warm 3.8–4.4 s; initial JS 0.22 MB gzipped |
| Owner steps | 19 in `MANUAL_SETUP.md`; nothing open for 1.0 |

## What went well

**The session protocol held across every interruption.** Sessions ended for several reasons: usage limits, crashed workers, `/clear` mid-phase, and a phase that waited three weeks on a payment. None lost work. Three things made this possible:
- Every task is one commit and is pushed straight away.
- `PROGRESS.md` holds the only live state.
- Each `[~]` task carries a `resume:` note.

A cold session could pick up from the file alone. Phase tags made "what was true at the end of Phase N" a `git checkout` away.

**The story as data, tested end to end.** The narrative is flags, conditions, objectives, triggers and sequences written as zod-checked data and run by a few pure runners (ADR-0024). That made the whole game testable: `story-skeleton.spec` plays the Prologue, all five nights and every ending in about ten minutes on each renderer. It caught real bugs no unit test would have:
- an area trigger that never fired when its conditions came true while you stood inside it;
- a skipped scene that dropped the scene chained after it;
- Night 1's gate scene playing again on Night 5.

**WebGPU-first with a real fallback.** Every material is a TSL node material. Every feature was checked on both renderers at every task. That discipline cost time on each task and saved a port at the end: Firefox and older browsers play the same game.

**Measuring before optimising.**
- **The perf route** has existed since Phase 4 and runs at every close that touches rendering, with the numbers in PERF_LOG. Regressions surfaced at the phase that caused them, not at the end.
- **The load-time fix** came from a CPU profile, not guesses. Two engine-level causes took WebGL's cold load from 26.4 s to 8.6 s and its warm load from ~13 s to 4.2 s (P18.3):
  - three's `compileAsync` linked programs one at a time;
  - the scene pass compiled materials under one render context and drew them under another.
- **Draw calls** were counted with the census tool. Lamps now redraw their shadows only when something changes, and the Chudail draws once.

**Release tooling that looks at the artifact.** `pnpm build:inspect` checks the files that will ship, not the source. It caught nine font URLs without a content hash before they could pin old fonts in players' caches. Running every e2e spec under the production Content-Security-Policy caught a library problem before any player saw it: three's Basis transcoder builds code with `new Function`, which the policy blocked, so the world would have loaded without textures.

**Secrets never leaked.** The ElevenLabs and Cloudflare keys lived only in `.env.local`. No key was ever printed, committed or put on a command line. The inspector checks that no value from that file reaches `dist/`. The one near miss was caught: wrangler's local Pages emulator quietly loaded every value in `.env.local`, the voice key included.

**Content in parallel.** P16 and P17 built the town's places with up to three subagents in separate worktrees, each owning disjoint files under a brief. They merged cleanly, and the orchestrator kept dependencies and `PROGRESS.md` to itself.

## What went wrong, and what it taught

**CI was red, then gone.**
- CI failed through all of Phase 2 and again from P10.5. Nobody saw it, because `cancel-in-progress` hid the failed runs and nothing checked after a push.
- From 2026-11-11, GitHub refused to start jobs at all (M13.1, deferred by the owner). Phases 13 to 19 closed on local verification only.
- While CI did run, software GL made the world specs crawl: about 2 fps, and about 0.6 fps in the open world. That forced shards, CI-length polls and `test.slow`.
- *Lesson:* check CI after every push, and treat "CI can't run" as a blocker with an owner, not a footnote. A local `CI=1` run is not CI.

**Synthesised sound didn't pass the ear.**
- The rain was built and checked by measurement (spectra, levels). The owner's first listen said "glass", and the fix sounded like "paper".
- The phone bell, the truck's idle, the jeep's stall and the generator are still synthesised placeholders.
- *Lesson:* for natural sounds, fetch recordings first and synthesise only as a fallback. Get the owner's ear early, because a spectrogram is not a listen.

**The WebGL fallback's draw budget.** Interiors seen through the sun's shadow cascades, door leaves, decals and per-item pickups pushed WebGL past PRD §6.1's draw budget in the dense town (Low 123–128 of 120, High ~301 of 300). WebGPU stays within budget everywhere. The overage was accepted for 1.0 with a documented plan (ADR-0025).
- *Lessons:*
  - Shadow passes multiply every draw.
  - A teleport under-reads draws by about 12, so measure flown in.
  - Count each phase's additions at the tightest view, not in a tidy scene.

**Blaming the wrong thing for frame spikes.** In P18.8, trains of 60–100 ms frames were bisected to a commit. A blank page drawing one shader at the game's GPU load turned out to have them too, so they were the machine's, and the bisect had been fooled because their rate drifts over hours.
- *Lesson:* run a no-game control (`pnpm perf:control`) before attributing a frame-time pattern to the game or to a commit.

**No Target-class hardware.** Every number is from an M4 Pro. The owner has no M1-class machine, so the PRD's Target numbers are estimates and PERF_LOG says so. The 60 fps "on Target" in the exit demo was never measured.

**Library traps.** Three cost the most time:
- **Rapier 0.19.2** corrupts its state when colliders are removed during play, so every collider is pooled and parked.
- **three r186** builds one shader per `InstancedMesh`, so we use shader instancing instead.
- **A first-ever WebGL visit on a Mac** spends ~21 s in one frame building Metal pipelines (34.8 s to Click to begin). A fresh browser profile doesn't reproduce it, because it needs the operating system's shader cache empty.

Each was found by measuring, recorded in Known Issues, and worked around without forking the library.

**Waiting on the outside world.** The voice lines waited about three weeks on an ElevenLabs billing problem (M15.1). Scenes were timed to placeholder blips, then retimed to the real lines. Starting each scene's timing from its lines, not from fixed times, would have made the retime cheaper.

**Self-inflicted test noise.** The process failures worth remembering:
- A Playwright MCP browser left running the game made e2e world loads miss their 60 s budget, at two closes.
- A `pnpm check` piped into `tail` hid a red exit code, and a broken commit went in.
- A worker reported "clean" after a bare `tsc` that skipped the app's tsconfig.

Each became a rule in memory:
- Close the MCP browser before e2e.
- Read the exit code, not the tail.
- Verify with `pnpm typecheck`.

**Release-day surprises.** None was hard and none was predictable from the docs:
- `vite preview` sends `Vary: Origin`, so the service worker's cache missed until it matched with `ignoreVary`.
- Playwright's service-worker blocking makes `register()` resolve with nothing instead of rejecting, which sent every spec to the fatal screen until the code guarded for it.
- `wrangler whoami` can't read who owns a token limited to Pages.
- Wrangler 4.171 redirects a new Pages project to Cloudflare Workers when an AI agent runs it. `--force` creates it on Pages (ADR-0026).

## Process notes for the next project
- **Keep:**
  - one phase per session;
  - one commit per task;
  - PROGRESS as the only state;
  - `resume:` notes;
  - briefs for subagents;
  - ADRs for decisions;
  - the owner's steps as numbered clicks in MANUAL_SETUP.
- **Keep:** a debug hook (`window.__DS__`) that tests drive the game through, and specs that play the story, not just render frames.
- **Earlier:** the owner's listen and look. Sound and feel were checked late, and the owner's ear rejected what measurements had approved.
- **Earlier:** a production-like environment in the tests: the CSP, the real host's headers, the release build. P19 found three issues that only showed under production conditions.
- **Earlier:** real target hardware, or an explicit budget for not having it.
- **Never again:** a phase closed without seeing CI's result.

## After 1.0
The post-1.0 backlog lives in `PROGRESS.md` → **Post-1.0 Backlog**. Each item there names its source in Known Issues or an ADR.
