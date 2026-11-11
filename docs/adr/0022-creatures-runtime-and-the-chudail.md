# ADR-0022: Creatures: a runtime of plain systems, brains as HFSMs over a world interface, a navmesh on demand, a CC0 body made wrong
- **Status:** Accepted
- **Date:** 2026-11-12 · **Phase:** P13
- **Refines:** ARCHITECTURE §15 (AI), §8 (events), §17 (the AI slice); ADR-0003 (systems, no ECS), ADR-0007 (navcat)

## Context
Phase 13 builds the AI framework and the first creature, the Chudail (BUILD_PLAN P13.1–P13.9, GDD §8.1): navigation, perception, memory and learning, a state machine, locomotion and a body with procedural animation, AI LOD and spawning, the backward footprints, a debug overlay. P14 adds the Pishach pack, the Nishi, the Listeners and the Horror Director on top, so the parts must be reusable and testable without a browser.

## Decision
- **Game-agnostic parts in `engine/ai/`** (pure, allocation-free per tick, unit-tested): `hfsm.ts` (typed nested states, `'*'` transitions, history, labels), `lod.ts` (near/far/dormant with hysteresis and a near budget), `steering.ts` (path following, speed modes, limited turning), `waypoint-graph.ts` (A* for far movement), `perception.ts` (cone, sight range by light and crouch, hearing with occlusion, awareness), `scent.ts`. One yaw convention everywhere (the player pose's).
- **A brain sees the world only through `CreatureWorld`** (player view, habits, time, dice, navmesh queries, hide spots, requests: cry, searched, catch, despawn), implemented by `creature-runtime.ts` and faked in unit tests, so the Chudail's whole flow (noise → investigate → chase → search → learn → catch) is tested without Rapier, the navmesh or a renderer.
- **The runtime is plain Scheduler systems** in the update phase (view, LOD 2 Hz, perception 10 Hz staggered, brain 10 Hz, locomotion every frame), with hot data in `CreatureSim` objects (ADR-0003). Perception's line of sight and hearing occlusion are a small per-tick ray budget (2 rays).
- **The navmesh streams on demand** (`LevelEnv.navDemand`): only while a creature is in the world, the debug view shows it or a test asks. The first full CI run with it always streaming timed out two e2e shards; a CI experiment with it on and off showed the dhaba specs fail with it and pass without.
- **Learning is per spot as well as per kind:** the player's habits keep the hide spots that fooled her (`fooledSpots`) besides GDD §8.1's +20 % per kind; a fooled spot is always checked again when near, which makes "she searches it the second time" happen as designed rather than by chance.
- **The body is a CC0 base made wrong in Blender:** Quaternius's Universal Base Characters, fetched from a public GitHub mirror pinned at a commit (the official download is itch.io only) and credited; `scripts/blender/chudail.py` prunes the rig to 23 bones, lengthens and thins her, and adds the sari and hair; the animation is procedural (two-bone IK to planted feet, backward feet at the ankle, look-at, wrong-motion layers), no clips.
- **Sounds are recorded, not synthesized** (the owner's preference): CC0 recordings for the lure and the catch, cut by the asset pipeline's new `trim`.
- **Hiding is minimal in P13** (enter, leave, unseen, searched), leaving the peek camera and held breath to P14.7.

## Consequences
- ✅ The Chudail's behaviour is covered by unit tests of the real brain and steering, and by an E2E in the world on both renderers and in CI mode.
- ✅ A session without creatures pays nothing for the navmesh or the creatures; with one near, she costs 2 draws (+2 per shadow map), ~0.1 ms of animation and ≤ 0.5 ms of navmesh steps.
- ⚠️ A spawn where no tiles exist yet must wait for them (the runtime's `spawnPoint` needs the mesh); P14's Director should want the navmesh a little before it spawns.
- ⚠️ She compiles her pipelines on first sight (a hitch at her first spawn) until P14 warms her at load; the navmesh's tile swaps can cost 1.3–2.4 ms in rare frames (navcat's removal allocates).
- ⚠️ CI did not verify P13's final state: GitHub stopped starting jobs (billing, M13.1) after the demand fix was pushed. The close was verified locally (full suite, both renderers, CI mode for the specs that had failed).
