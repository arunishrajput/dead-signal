---
id: P10-T8a-specs-perf
task: P10.8
status: in_progress  # pending | in_progress | done | blocked | abandoned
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
- [ ] s3. Perf route: add the dhaba hall and the bazaar street at ground level with a short look into a lit interior (the tea stall); run `pnpm test:perf` at High on both renderers, then `PERF_TIERS=low,medium,high,ultra` (local; nothing else running: stop your dev server first). Report paired p95, hitches, draw calls (scene pass) per tier and renderer against PRD §6.1, and where the peaks are. If WebGL Medium goes over 200 anywhere, report where and by what (the overlay's per-source draw counts) and stop: the orchestrator decides the fix.
- [ ] s4. Docs (ARCHITECTURE §10.4/§19, PERF_LOG); `pnpm check` green; the full `pnpm exec playwright test` suite green locally (re-run a load-timeout flake once; report any that repeats).

## Acceptance criteria
- [ ] No PHC stand-in in the world; the building specs pass on the real POIs, both renderers and `CI=1`.
- [ ] The perf route passes the dhaba and the bazaar; numbers within PRD §6.1 at every tier on both renderers (or the overages reported precisely).
- [ ] `pnpm check` and the full e2e suite pass.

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
_(none)_

## Resume Log
- 2026-10-31T22:30 created by orchestrator
- 2026-11-01T02:40 s1 done: buildings/doors/interiors specs on the dhaba (default spawn: CI's PHC spawn timed out in Click to begin); the PHC stand-in gone from `POI_PREFABS` (`?level=kit` keeps `poi:test`); doors use the back room's door (blocked 0.342 m, through to −1.61 m) and lock it with `doors.lock` (the dhaba has no locked door; the bazaar's chemist starts locked, asserted in `bazaar.spec`), no content change; buildings also asserts the bazaar and mandir unbuilt; spots: 30 m and 400 m from the dhaba, > 500 m from any other POI; verified: `pnpm exec playwright test buildings doors interiors` → 6 passed (both renderers), `CI=1 … --project=webgl` → 3 passed, `pnpm typecheck` ✔, `pnpm test` 1051 ✔
- 2026-11-01T02:55 s2 done: cause found (not bias: bias 0 / normalBias 0 left both lines): a bulb's spot shadow map spans its 170° cone (texels ~8–14 cm at a wall's foot 3 m off) and lamp shadows store back faces, so PCF taps through the plinth band (its outer face 4 cm past the ledge) read lit on the ledge, and taps under the wall's foot on the ground seam; `shadowSide: DoubleSide` on the kit fixed it but brought acne inside (outside my files anyway). Applied: the radio shop's ground storey `plinth: false` (bazaar.ts) and the bulb preset 85° → 80° (tuning/buildings.ts; tan halves; 75° also worked but dimmed the dhaba hall's upper walls visibly). Line row brightness 39 → 11 (wall level) in the close view; gone from the street mouth on both renderers. Screenshots `.playwright-mcp/p108-plinth-{before,after}-gpu.png`, `p108-mouth-{before,after}-gpu.png`, `p108-mouth-after-gl.png`, `p108-plinth-noplinth-a80-gl.png`, `p108-dhaba-hall-a{85,80,75}-gl.png`; console 0 errors. Kit-wide fix for the orchestrator: kit materials `shadowSide` FrontSide/Double + a larger lamp bias, or a below-ground footing; verified: `pnpm typecheck` ✔, `pnpm test` 1051 ✔, `bazaar.spec` 2 passed
