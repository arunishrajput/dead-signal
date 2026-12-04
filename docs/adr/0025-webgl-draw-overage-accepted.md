# ADR-0025: The WebGL fallback's draw calls in the dense town are accepted over PRD §6.1's budget for 1.0
- **Status:** Accepted (the owner, 2026-12-04)
- **Date:** 2026-12-04 · **Phase:** P18.1
- **Refines:** PRD §6.1 (draw-call budgets, the render-submission budget); ARCHITECTURE §9 (rendering); ADR-0016 (lighting), ADR-0017 (post)

## Context
P18.1's POI sweep (`pnpm perf:pois`: 86 views at every POI's markers, each tier, both renderers, 22:00) measured every place in the game for the first time. After this phase's levers (lamps redraw their shadow maps only when something near them changes; the moon's cascades skip dim rain and storm nights; door leaves cast by their own distance; single-pass particles; the Chudail as one draw), **WebGPU is within its draw budget in every view at every tier**. **WebGL is over only in the dense town on a clear night:** Low 15 views (max 147 / 120, the Talkies' auditorium), Medium 12 (229 / 200), High 1 (305 / 300), Ultra none. The draws that remain are structural: each building is one draw per kit material (up to 8) and per prop material (up to 7) in every pass it falls in, and the terrain one per chunk.

The draw budgets stand in for the CPU's render submission (PRD §6.1: ≤ 3 ms on Target). Measured on Dev (M4 Pro, a dev build, WebGL Low at the Talkies): 1.3 ms at 78 draws, 1.8 ms (p95 2.2) at 142, about 8 µs a draw; an M1-class Target is roughly 1.5× slower, so the worst view sits near the 3 ms line, with the GPU's frame well inside 16.7 ms. No Target-class machine is available to measure (the owner, 2026-12-04).

## Decision
- **Ship 1.0 with the WebGL fallback's draws over budget in these views,** recorded per view in `docs/PERF_LOG.md` (P18). WebGL is the fallback (Chrome, Edge and Safari run WebGPU); the frame-time budgets (paired p95 ≤ 18 ms, no hitches) are what the release is held to, and the perf route and the sweep check them on both renderers.
- **The structural fix goes to the post-1.0 backlog:** one material per building shell (the kit's slots as texture-array layers indexed per vertex, the looks as uniform arrays) and the outdoors hidden from inside a closed room (the rooms' portals already exist: `poi-interiors.ts`). Together they'd take every view under budget on every tier.

## Consequences
- ✅ No visual change and no 1–2 extra sessions in Phase 18; the cheap levers bought what they could (WebGL High 15 views over → 1; storms well under).
- ⚠️ On a weak CPU with WebGL only, the densest town views may cost a frame's render submission near 3 ms; the dynamic resolution doesn't help CPU-bound frames.
- ⚠️ The draw-call checks in `perf-pois.spec.ts` stay soft and report these views; the perf route's WebGL Low peaks (the bus stand, the chowk) remain a few draws over.

## Alternatives considered
- **The structural fix now:** meets every budget, but rebuilds how every building draws (every look re-checked) for the fallback renderer only.
- **Raising WebGL's budgets:** the measured submit cost says 120 was about right for Target; changing the number would hide the cost, not remove it.
- **Fewer far props or a far-building LOD on Low:** a big POI's props merge into one mesh per material, so there's no per-prop distance; a flat-coloured far LOD shows at the distances that matter at night.
