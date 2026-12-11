# Architecture Decision Records

An ADR records a significant decision: what was decided, why, and what it costs. Write one when a choice is hard to reverse, affects several modules, or picks between real alternatives. Superseded ADRs are kept and marked, never deleted.

| # | Title | Status |
|---|---|---|
| [0001](0001-webgpu-first-rendering.md) | WebGPU-first rendering with TSL and automatic WebGL2 fallback | Accepted |
| [0002](0002-rapier-physics.md) | Rapier physics via @react-three/rapier with manual stepping | Accepted |
| [0003](0003-state-loop-events.md) | Scheduler + vanilla stores + typed event bus (no ECS) | Accepted |
| [0004](0004-asset-strategy.md) | Procedural + CC0 asset strategy, optimized assets committed, no LFS | Accepted |
| [0005](0005-workflow-trunk-per-task-commits.md) | Claude-only workflow: trunk, per-task commits, phase tags, briefs | Accepted |
| [0006](0006-tooling.md) | Tooling: pnpm, Vite, TypeScript, Biome, Vitest, Playwright, GitHub Actions | Accepted (outcome finalized in P0) |
| [0007](0007-navigation-navcat.md) | Navigation with navcat (pure JS), tiles built in a worker per chunk | Accepted |
| [0008](0008-no-three-webgpu-alias.md) | No `three` → `three/webgpu` alias; one instance through the shared `three.core.js` | Accepted |
| [0009](0009-voice-lines-elevenlabs-v4.md) | Voice lines generated with ElevenLabs Eleven v4 | Accepted |
| [0010](0010-post-pipeline-stages.md) | Post pipeline in two stages, with tone mapping between them | Accepted |
| [0011](0011-player-kcc-own-ground-snap.md) | Player controller on Rapier's KCC, with our own ground snap and contact filtering | Accepted (refines 0002) |
| [0012](0012-asset-pipeline-implementation.md) | Asset pipeline implementation: committed fetch lock, `ktx create`, single-file LOD chains, Vite-shipped transcoder | Accepted (implements 0004) |
| [0013](0013-terrain-and-streaming.md) | Terrain and streaming: a generic height recipe, worker chunks from a posted spec, pooled colliders | Accepted |
| [0014](0014-vegetation-rendering.md) | Vegetation: procedural trees, shader instancing, runtime impostors, compile before drawing | Accepted |
| [0015](0015-time-of-day-and-lighting.md) | Time of day and lighting: a two-part sky, the sky as the environment, budgeted cascades, a fixed lamp pool | Accepted |
| [0016](0016-weather-and-atmosphere.md) | Weather and atmosphere: real-time blends, analytic fog, stateless particles, lightning on the key light | Accepted |
| [0017](0017-post-stack-and-vertical-slice.md) | The final post stack: SSAO from depth, bloom from the scene pass, post draws counted apart | Accepted |
| [0018](0018-audio-engine.md) | The audio engine: procedural first, one graph, fades at every edge | Accepted |
| [0019](0019-buildings-kit-prefabs-interiors.md) | Buildings: a code-generated kit batched per slot, prefabs as data built in slices, interiors as rooms, shadow cameras that name what they see | Accepted |
| [0020](0020-interaction-items-overlays.md) | Interaction, items and overlays: one focus for everything you touch, an immutable inventory behind a service, overlays that pause the world, UI ports | Accepted |
| [0021](0021-sessions-saves-menus.md) | Game sessions, saves and the menus: a session per scene mount, slices applied before anything reads them, quarantine instead of deletion, the radio dial as the menu | Accepted |
| [0022](0022-creatures-runtime-and-the-chudail.md) | Creatures: a runtime of plain systems, brains as HFSMs over a world interface, a navmesh on demand, a CC0 body made wrong | Accepted |
| [0023](0023-fear-and-the-horror-director.md) | Fear and the Horror Director: a heart in BPM, a Director that only asks, scares as data, logs that outlive a retry | Accepted |
| [0024](0024-narrative-systems.md) | Narrative systems: the story as data over a few pure runners, chapters that follow the clock, the Other Kalaghat as one eased value | Accepted |
| [0025](0025-webgl-draw-overage-accepted.md) | The WebGL fallback's draw calls in the dense town are accepted over PRD §6.1's budget for 1.0 | Accepted |
| [0026](0026-release-build-and-hosting.md) | The release build: relative base, private sourcemaps, gated debug flags, content-hashed assets, an offline cache, direct upload to Cloudflare Pages | Accepted |
| [0027](0027-open-source-licensing.md) | Open source: MIT for the code, CC BY 4.0 for the game's own content | Accepted |

## Template
```markdown
# ADR-NNNN: <title>
- **Status:** Proposed | Accepted | Superseded by ADR-XXXX
- **Date:** YYYY-MM-DD · **Phase:** PN

## Context
<forces at play, constraints, what prompted the decision>

## Decision
<what we will do>

## Consequences
<positive, negative, follow-ups, how we'd know it was wrong>

## Alternatives considered
<option, and why not>
```
