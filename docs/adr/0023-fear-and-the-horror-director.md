# ADR-0023: Fear and the Horror Director: a heart in BPM, a Director that only asks, scares as data, logs that outlive a retry
- **Status:** Accepted
- **Date:** 2026-11-14 · **Phase:** P14
- **Refines:** ARCHITECTURE §15 (AI), §8 (events); ADR-0022 (the creature runtime); GDD §7.8–7.9, §8.2–8.4, §9

## Context
Phase 14 adds the rest of the roster (the Pishach pack, the Nishi, the Listeners), full hiding, death sequences, the player's fear (Dhadkan) and the Horror Director that paces it all (BUILD_PLAN P14.1–P14.9). The Director has to build dread over minutes, respect budgets (no jump scare spam, no repeats), adapt to deaths, and give the story (P15–P17) a way to take over, all testable without a browser. A death's retry remounts the whole game scene and reloads a save from before the death (ADR-0021), so anything kept only in the session forgets what just happened.

## Decision
- **Fear is a heart rate, not a stat** (`game/ai/fear/`): a pure model at 10 Hz eases BPM (60 rest, 180 max) toward a target summed from darkness (`LightManager.lightAt`, now lamps too), creatures near, seen and chasing, being alone, covered ears, and decays event spikes. The BPM is diegetic (the heartbeat's rate) and drives the screen, the camera's sway, the hallucination chance the Director reads, and panic (a coarse look, a jerk toward the last sound, maybe a dropped torch). Saved (`fear` slice v1).
- **The Director only asks** (`game/ai/director/director.ts`, pure): it reads tension (fear, a creature near, dark, story, the quiet since the last scare, less after deaths) and runs Relax → Build → Peak → Fade, emitting typed requests (`pacing`, `scare`, `spawn`, `hint`, `withdraw`, `want-nav`, `nishi`). `DirectorSystem.tsx` applies them through the creature runtime, a `ScarePlayer` port and the navmesh's demand. It never moves a creature or plays a sound itself, so the 20-minute pacing simulation and every budget run as unit tests with a fake context.
- **Scares are data** (`content/scares/library.ts`, zod `ScareDef`): class, weight, cooldown, `requires`/`forbids` context tags and a list of steps for a small set of executors (sound at a position, ambience, doors, lights, lightning, voice, apparitions, echo steps, moved objects, the Chudail's drop, meta). The Director picks among the scares whose tags fit, weighted. Adding a scare means adding data, not code.
- **Budgets and mercy measure wall-clock time in logs that outlive the session** (`deaths.ts`: `SESSION_DEATHS`, `SESSION_SCARES`): a new Director after a retry `recall`s the scares played in the last 20 minutes, and mercy (2 deaths within 10 min → 5 min of longer Relax, slower chases) counts real deaths. Neither is saved: a reload from the title starts fresh.
- **The story overrides through a narrow API:** `lock`, `script(pacing)`, `reserve`/`release` scare ids, `queue(id)`; the Nishi has its own `NishiApi` for scripted calls.
- **Each creature fits the shape it needs:** the Chudail and the Pishach are runtime kinds (`CreatureKindDef`: tuning, ward, iron, brain; ADR-0022), with the pack coordinator on top of the runtime; the Nishi is a system of its own (a voice behind you, a look and approach test, no body until it takes you); the Listeners are 336 instanced shades with an unobserved-movement budget, not 336 runtime creatures.
- **The navmesh is wanted before a spawn** (`want-nav`), and a failed spawn retries in 5 s, so a creature never waits on tiles in front of the player.
- **Deaths are short first-person sequences** from a pure pose function per killer, begun at the catch; the death screen follows.

## Consequences
- ✅ Pacing, budgets, mercy, the Nishi's look math, fear, the death poses and the scare player are unit-tested; E2E covers the pack, the Nishi, hiding, the Listeners and the death sequences on both renderers.
- ✅ The story phases get pacing control and scripted scares without touching the Director's internals.
- ✅ Playtests are scripted (`pnpm playtest:night`, `__DS__.director.since`): two 10-minute walks found the retry replaying scares and Build's hints starting chases too early, both fixed in P14.9.
- ⚠️ A walker who never hides dies about twice in 10 minutes at night (the Chudail sees a lit torch from 40 m). That's the design (hide, douse the torch, use the bells), but the Prologue and Night 1 (P16) need gentler settings (the story's `script` and a per-night tuning).
- ⚠️ The Listeners' positions aren't saved yet (P15.5's broadcast moves them for real); several scares want recordings they don't have yet (Known Issues).

## Alternatives considered
- **The Director moving creatures and playing sounds directly:** simpler wiring, but it couples pacing to every system and makes the pacing simulation need a world. Requests keep it pure.
- **A behaviour tree or utility AI for pacing:** the four-state cycle with timers and a tension threshold is all GDD §9 asks for; a plain state machine is easier to test and to tune.
- **Scares as code (one function each):** quicker for the first few, but 29+ scares with tags and cooldowns are easier to review and balance as data with a handful of executors.
- **Keeping the scare history in a save slice:** a retry reloads a save from *before* the scares that led to the death, so a saved history would forget exactly the scares that must not replay.
- **Fear as an abstract 0–100 meter:** a BPM is what the player hears and what the GDD calls Dhadkan, and maps directly onto the heartbeat and the panic threshold.
