---
id: P10-T8a-specs-perf
task: P10.8
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: building specs on the real POIs, the stand-in removed, the perf route through the dhaba and the bazaar

## Goal
Phase 10 closes with real POIs (the dhaba, the bazaar, the mandir) in the world. The P10.3–P10.5 e2e specs still run against the **test prefab standing in at the PHC pad** (`content/pois/index.ts`'s `standIn`), which shouldn't ship in the open world. Move those specs onto the real POIs, remove the stand-in from the world (keep `prefab:test` in `?level=kit`), clear the bazaar's follow-ups, and make the **perf route** measure the buildings: it must pass through (or right by) the dhaba's hall and along the bazaar street at ground level, with a few seconds' look into a lit interior, at every tier on both renderers. The orchestrator then runs the close (full e2e, build, `pnpm test:perf`, docs, tag).

## Read first
- `CLAUDE.md`, memory note on CI (software GL; state-only world specs; `test.slow`; polls)
- `docs/ARCHITECTURE.md` §10.4 (all P10 paragraphs), §19 (perf recorder, perf route, `PERF_LEVEL`, budgets)
- `tests/e2e/buildings.spec.ts`, `doors.spec.ts`, `interiors.spec.ts`, `dhaba.spec.ts`, `bazaar.spec.ts`, `mandir.spec.ts` (if the mandir has landed), `tests/e2e/perf-route.spec.ts`, `tests/e2e/perf.spec.ts`, `playwright.perf.config.ts`
- `src/content/pois/index.ts`, `src/content/pois/dhaba.ts`, `bazaar.ts`
- PROGRESS → Current Phase (the bazaar's follow-ups), PRD §6.1 (draw-call budgets per tier: WebGL/WebGPU Low 120/150, Medium 200/250, High 300/400, Ultra 450/600, counted on the scene pass)

## Files owned (ONLY these may be created or modified)
- `tests/e2e/buildings.spec.ts`, `doors.spec.ts`, `interiors.spec.ts` (retarget to the dhaba/bazaar; keep every assertion's intent: streaming tiers and parked colliders, door blocking/opening/locking, ambient/reverb/rain/culling/lamps), `tests/e2e/perf-route.spec.ts` / `perf.spec.ts` and the route's data wherever it lives
- `src/content/pois/index.ts` (remove the PHC stand-in from `POI_PREFABS`; `?level=kit` keeps its own use of the test prefab), `src/content/pois/dhaba.ts`, `bazaar.ts` (only: a locked door and an open door if the door spec needs all states and the POIs lack one: e.g. the dhaba's kitchen store locked; small, sensible additions only)
- `src/game/world/poi-interiors.ts`, `src/content/tuning/buildings.ts`, `src/content/tuning/lights.ts` (only for the radio shop's plinth light line: a lamp shadow bias/normal bias for interior lamps, or the lamp's placement in `bazaar.ts`)
- `docs/ARCHITECTURE.md` §10.4 (the bazaar and mandir in `POI_PREFABS`, the decal atlas's size, the stand-in gone), §19 (the perf route's new stretch), `docs/PERF_LOG.md` (a P10 entry with your numbers)

## Steps
- [x] s1. Retarget `buildings`, `doors`, `interiors` specs to the real POIs (the dhaba for doors/interiors/streaming; the bazaar's shops where a second POI helps); choose spots with comfortable margins from every POI's near ring (the bazaar's `interiors.spec` spot was 114.6 m with near at < 112 m); remove the stand-in; run them on both renderers and with `CI=1 --project=webgl`.
- [x] s2. The radio shop's plinth light line (fix or reduce; screenshot before/after).
- [x] s3. Perf route: add the dhaba hall and the bazaar street at ground level with a short look into a lit interior (the tea stall); run `pnpm test:perf` at High on both renderers, then `PERF_TIERS=low,medium,high,ultra` (local; nothing else running: stop your dev server first). Report paired p95, hitches, draw calls (scene pass) per tier and renderer against PRD §6.1, and where the peaks are. If WebGL Medium goes over 200 anywhere, report where and by what (the overlay's per-source draw counts) and stop: the orchestrator decides the fix.
- [x] s4. Docs (ARCHITECTURE §10.4/§19, PERF_LOG); `pnpm check` green; the full `pnpm exec playwright test` suite green locally (re-run a load-timeout flake once; report any that repeats).

## Acceptance criteria
- [x] No PHC stand-in in the world; the building specs pass on the real POIs, both renderers and `CI=1`.
- [x] The perf route passes the dhaba and the bazaar; numbers within PRD §6.1 at every tier on both renderers (or the overages reported precisely). (Draws within budget after `P10-T8b`; Ultra's forest GPU cost reported there.)
- [x] `pnpm check` and the full e2e suite pass.

## Verification commands
```bash
pnpm check
pnpm exec playwright test
pnpm test:perf
PERF_TIERS=low,medium,high,ultra pnpm test:perf
```

## Out of scope
- Draw-call reduction work beyond reporting (the orchestrator decides); new POIs; the phase close itself (tag, session log).
- Dependency changes; `PROGRESS.md`.

## Blockers
**s3's stop condition hit: WebGL Medium is over 200 (209). The orchestrator decides the fix; s4 (docs, full e2e) not started, because its numbers would change.**

Perf route v3 at 139949e plus this commit's route (1920×1080, vsync, the schedule's weather, 3,094 m). Draws are the recorder's scene-pass max against PRD §6.1; **bold** breaks a budget. Triangles are within budget and no sample held the player in any run.

| Backend | Tier | Paired p95 | Max frame | Hitches (start · run) | Draws / budget | Triangles | Streaming max (cap 2 ms) |
|---|---|---|---|---|---|---|---|
| WebGL | Low | 16.7 | 33.4 | 0 · 0 | **131 / 120** | 0.50 M | 1.9 |
| WebGL | Medium | 16.7 | 33.4 | 0 · 0 | **209 / 200** | 0.99 M | 1.6 |
| WebGL | High | 16.7 | 33.4 | 0 · 0 | **315 / 300** (both runs) | 1.80 M | 1.6 |
| WebGL | Ultra (rerun) | 16.8 | 33.5 | 0 · 0 | 349 / 450 | 2.62 M | 1.5 |
| WebGPU | Low | 16.7 | 33.4 | 0 · 0 | 132 / 150 | 0.53 M | **3.7** |
| WebGPU | Medium | 16.7 | 33.4 | 0 · 0 | 211 / 250 | 1.04 M | **2.6** |
| WebGPU | High (3 runs) | 16.7 | 16.8, 66.7, 33.4 | 0 · 0, **3**, 0 | 317, 317, 316 / 400 | 1.91 M | **2.3, 2.3, 2.1** |
| WebGPU | Ultra | 16.7 | 50.0 | 0 · 0 | 351 / 600 | 2.75 M | **2.2** |

`pnpm test:perf` therefore fails everywhere but WebGL Ultra. Only those overages fail it: paired p95, JS systems (p95 ≤ 2.5 ms) and streaming p95 (0.1 ms) are within budget in every run.

**Where the draws peak.** No per-source overlay exists (the overlay has only the streaming and buildings lines), so sources were measured by hiding each top-level scene group in turn at the peak's position and yaw, in a dev build with the clock held at the route's game time, flown in at 15 m/s. Each group came back to its baseline and the sources sum exactly to the total. Shadow passes are included in each source.

| WebGL | Spot (route distance) | Total | trees | terrain | grass | buildings | roadside | props | roads | furniture | streetlights | rest |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Medium | grove stop (−105, −309), yaw 75, mandir 69 m, near (995 m) | **209** | 63 | 37 | 25 | 25 | 19 | 12 | 9 | 7 | 3 | 9 |
| Medium | dhaba hall (−851.4, −697.5), yaw −135 (26 m) | 200 (route 202) | 21 | 28 | 23 | **76** | 19 | 7 | 8 | 6 | 3 | 9 |
| Medium | highway (−746, −698), yaw −82 (150 m) | 199 (route 201) | 63 | 27 | 25 | 25 | 19 | 16 | 6 | 8 | 3 | 7 |
| Medium | same spot, **off the route's heading**, yaw 135 | **217** | 63 | 31 | 24 | 40 | 17 | 21 | 4 | 7 | 3 | 7 |
| Low | grove stop, yaw 105 | 127 (route 131) | 21 | 24 | 16 | 22 | 11 | 9 | 8 | 4 | 3 | 9 |
| Low | dhaba hall, yaw −120 | 124 | 9 | 19 | 13 | **43** | 13 | 4 | 7 | 4 | 3 | 9 |
| High | dhaba hall, yaw −120 | 311 (route 315) | 30 | 39 | 28 | **140** | 34 | 7 | 9 | 12 | 3 | 9 |

"rest" is the sky (1) and the rain, splash, mote and mist meshes (2 each), which draw even with no rain falling. Without the mandir the grove stop would read 184 on Medium.

Things the fix has to account for:
- **The route's max isn't the ceiling.** At the highway spot a look back toward the dhaba draws 217 on Medium, 8 past the route's peak; the route only looks ahead. Only this spot and the three stops above were swept.
- **Teleporting under-reads.** The grove stop reads 197 after a teleport and 208–209 after flying in, so specs and hand checks that teleport miss about 12 draws.
- **Medium and Low have no shadowed lamp slots** (`lights.shadowed` 0), so their building draws are the main pass and the key light's cascades. High's hall has 2 shadowed lamps.

**WebGPU streaming cap:** in all 5 WebGPU runs the streaming max is the mandir's build slice in play (`playSliceMaxMs` 3.7, 2.6, 2.3, 2.3, 2.1, against 3.7, 2.6, 2.3, 2.2, 2.1), one slice per run at about 50 s into the flight; its longest step is 1.6–3.1 ms. WebGL's mandir slice stays at 1.4–1.7 ms. Which step it is isn't known: `buildings.stats()` doesn't expose `maxStepAt`.

**WebGPU hitches:** 3 frames of 67–95 ms at 89–90 s in one of three High runs, with 54–64 ms of script in the rAF for two of them. The other two runs had none. Cause not identified (no `?debug` hitch log for that run); it may be the intermittent stall in Known Issues, unverified. The machine was busy with Spotlight and system indexing shortly before this sweep, settled to load < 3 at its start.

**WebGL Ultra's first attempt** timed out at 60 s waiting for Click to begin (fourth in the sweep); the rerun passed. Not repeated.

**Needed from the orchestrator:** which draw-call reduction to apply, and whether §6.1 applies to free-look views like the 217. Then rerun s3's sweep and do s4.

## Resume Log
- 2026-10-31T22:30 created by orchestrator
- 2026-11-01T02:40 s1 done: buildings/doors/interiors specs on the dhaba (default spawn: CI's PHC spawn timed out in Click to begin); the PHC stand-in gone from `POI_PREFABS` (`?level=kit` keeps `poi:test`); doors use the back room's door (blocked 0.342 m, through to −1.61 m) and lock it with `doors.lock` (the dhaba has no locked door; the bazaar's chemist starts locked, asserted in `bazaar.spec`), no content change; buildings also asserts the bazaar and mandir unbuilt; spots: 30 m and 400 m from the dhaba, > 500 m from any other POI; verified: `pnpm exec playwright test buildings doors interiors` → 6 passed (both renderers), `CI=1 … --project=webgl` → 3 passed, `pnpm typecheck` ✔, `pnpm test` 1051 ✔
- 2026-11-01T02:55 s2 done: cause found (not bias: bias 0 / normalBias 0 left both lines): a bulb's spot shadow map spans its 170° cone (texels ~8–14 cm at a wall's foot 3 m off) and lamp shadows store back faces, so PCF taps through the plinth band (its outer face 4 cm past the ledge) read lit on the ledge, and taps under the wall's foot on the ground seam; `shadowSide: DoubleSide` on the kit fixed it but brought acne inside (outside my files anyway). Applied: the radio shop's ground storey `plinth: false` (bazaar.ts) and the bulb preset 85° → 80° (tuning/buildings.ts; tan halves; 75° also worked but dimmed the dhaba hall's upper walls visibly). Line row brightness 39 → 11 (wall level) in the close view; gone from the street mouth on both renderers. Screenshots `.playwright-mcp/p108-plinth-{before,after}-gpu.png`, `p108-mouth-{before,after}-gpu.png`, `p108-mouth-after-gl.png`, `p108-plinth-noplinth-a80-gl.png`, `p108-dhaba-hall-a{85,80,75}-gl.png`; console 0 errors. Kit-wide fix for the orchestrator: kit materials `shadowSide` FrontSide/Double + a larger lamp bias, or a below-ground footing; verified: `pnpm typecheck` ✔, `pnpm test` 1051 ✔, `bazaar.spec` 2 passed
- 2026-11-06T15:40 s2 correction: the WebGL street-mouth shot cited above (`p108-mouth-after-gl.png`) was taken at 75°/0.7, not the final 80°/0.8, and the close-up `p108-plinth-noplinth-a80-gl.png` used a runtime override. Retaken at the final values (`p108-mouth-final-gl.png`): reduced, not gone: a faint seam remains at the wall's foot on both renderers. The dhaba's plinths weren't rechecked. The 80° change reaches every bulb in every POI, beyond the radio shop.
- 2026-11-06T15:40 s3 done, stop condition hit: route v3 through the dhaba's hall (a spin), the tea stall (a 4 s look) and the bazaar street; `perf.json` gains `drawPeaks`, `drawsByPlace`, `pois`; numbers under Blockers; verified: `PERF_TIERS=low,medium,high,ultra pnpm test:perf` → 8 failed (7 on budgets, WebGL Ultra's load timeout); WebGL Ultra rerun → passed; WebGPU High rerun → failed on streaming max 2.1, 0 hitches; `pnpm check` → 1051 tests passed, lint and layers clean. Status blocked; s4 not started.
- 2026-11-08T11:41 s3 and s4 finished by `P10-T8b-draw-calls` (its s6): the draw-call fix, the sweep, ARCHITECTURE §10.4/§19 and PERF_LOG; `pnpm check` and the full e2e suite pass. Status done.
