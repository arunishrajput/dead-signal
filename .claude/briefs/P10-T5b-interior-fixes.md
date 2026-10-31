---
id: P10-T5b-interior-fixes
task: P10.5b
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: interior follow-ups: dust motes, lamp haze through walls, eave drips, shelter packing, unshadowed lamps

## Goal
P10.5 made rooms work but exposed five weather/lighting systems that assumed no interiors (its report, quoted in PROGRESS → Known Issues). Fix the four that show at every POI and make the fifth as small as it can be, before the dhaba (P10.6) is dressed:
1. **Dust motes** (`PARTICLES_TUNING.dust`, `engine/render/motes.ts`) now fill every roofed space and glare as bright, soft orbs a few cm wide around a bulb (screenshot `.playwright-mcp/p105-inside-night-webgl.png`). They should read as fine dust **caught in the torch's beam** (and faintly in a lamp's cone): tiny, sparse, mostly invisible outside a beam. Retune and, if needed, weight the packed spot lights' contribution by how close the mote is to a cone's axis, clamp brightness and size, and thin them indoors.
2. **Lamp haze through walls**: the volumetric pass (`engine/render/post/volumetric.ts`) lights the fog's haze from local lamps with no shadow test, so a lit interior lamp makes a warm glow outside its walls. Make interior lamps (`PoiBuild.lights` with `interior: true`) not feed the haze, or feed it only while the camera is in their room (a per-lamp `haze` flag the light manager carries to its slots, or the cheapest equivalent); outdoor lamps (streetlights, a verandah bulb) keep it.
3. **Eave drips start in mid-air**: drips start at a shelter's top (`drips.ts` uses `b.max[1]`), and a gable's shelter box reaches its ridge. Give a shelter an optional `eaveY` (the roof's lowest edge: the wall top for a gable or hip, the low side for a lean-to; the slab for an awning) that drips use; the builder fills it (`prefab-builder.ts` emits `PoiBuild.shelters`). Rain coverage keeps using the box.
4. **Shelter packing**: `createShelterNodes.pack` takes the first 16 shelters in registration order within range, so with several POIs a near roof can be left out (rain inside). Pack the **nearest** `max` within range (selection without allocation), and the drips' and motes' pickers likewise if they share the problem.
5. **Unshadowed lamps light through walls** (Low/Medium, or when the shadowed slots are taken): give lamps in the room the camera is in the shadowed slots first (priority boost), and shorten an interior lamp's range when it has no shadow and the camera isn't in its room; document what's left in Known Issues terms in the report.

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §9.2 (volumetric light), §9.3 (light manager, ambient volumes), §9.4 (shelters, rain, motes, drips), §10.4 (Interiors (P10.5))
- `src/engine/render/motes.ts`, `drips.ts`, `shelters.ts` (+ tests), `src/engine/render/post/volumetric.ts`, `src/engine/render/tsl/packed-lights.ts`, `src/engine/render/light-manager.ts` (+ test), `src/content/tuning/particles.ts`, `src/content/tuning/lights.ts`
- `src/game/atmosphere/AmbientParticles.tsx`, `src/game/world/poi-interiors.ts`, `src/game/buildings/prefab-builder.ts`, `src/game/render/post.ts` (`LAMP_VOLUME`, `registerVolumetricMedium`)

## Files owned (ONLY these may be created or modified)
- `src/engine/render/motes.ts`, `drips.ts`, `shelters.ts`, `light-manager.ts`, `post/volumetric.ts`, `tsl/packed-lights.ts` and their tests
- `src/content/tuning/particles.ts`, `src/content/tuning/lights.ts`, `src/content/tuning/buildings.ts`
- `src/game/atmosphere/AmbientParticles.tsx`, `src/game/render/post.ts`, `src/game/world/poi-interiors.ts` (+ test), `src/game/buildings/prefab-builder.ts`, `src/game/world/WorldBuildings.tsx` (wiring only)
- `docs/ARCHITECTURE.md` §9.2–§9.4, §10.4 (update the sentences these change)

## Interfaces / contracts to honor
- No new shader variants compiled during play; no allocation in per-frame code; everything on `?renderer=webgl` too.
- Keep the existing e2e specs green: `particles`, `rain`, `lightning`, `interiors`, `buildings`, `doors`, `lighting`, `slice` (run them with `pnpm exec playwright test <files>`).
- Measure GPU cost changes with the `?debug` overlay or `pnpm perf:post` at the PHC stand-in (`?spawn=phc-hostel`) at night with lamps on.

## Steps
- [x] s1. Shelter packing nearest-first + `eaveY` (shelters, drips, builder) + tests.
- [x] s2. Motes retune (and the beam weighting/clamps if tuning alone can't) + tests where pure.
- [x] s3. Interior lamps out of the haze (except while the camera is in their room) + tests.
- [x] s4. Unshadowed lamp leak mitigation + light-manager tests.
- [x] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab), both renderers, at the PHC stand-in: inside at night with lamps on (motes fine, no orbs), outside at night (no warm haze bleeding past walls; outdoor streetlights' haze unchanged at the junction, `?spawn=dhaba`), rain at a gable's eaves (drips from the eave line), Medium tier inside and outside. Screenshots before/after in the report. Docs; `pnpm check` green.

## Acceptance criteria
- [x] The five issues fixed or (5) reduced, each shown by a screenshot or a test.
- [x] `pnpm check` and the listed e2e specs pass on both renderers; no console errors; no compile hitches in play.

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/particles.spec.ts tests/e2e/rain.spec.ts tests/e2e/interiors.spec.ts tests/e2e/buildings.spec.ts tests/e2e/lighting.spec.ts
```

## Out of scope
- Rain-on-roof sound (parked by the owner); new POIs (P10.6); AO or post changes beyond the volumetric's lamp list.
- Dependency changes; `PROGRESS.md`.

## Blockers
_(none)_

## Resume Log
- 2026-10-31T09:20 created by orchestrator
- 2026-10-31T11:31 s1 done: `Shelters.nearest` (k-nearest insertion, no alloc) + `version`; `createShelterNodes.pack` and `planDripSpots` nearest-first; `ShelterBox.eaveY` + `eaves` side mask (builder: piece min y, sides from spec shape × matrix); drips at eaveY on eave sides, skip spots under another roof, replan on version; verified: `pnpm typecheck` ok, `pnpm lint` ok, `pnpm test` 124 files / 1028 tests pass
- 2026-10-31T11:58 s2 done: `packedLightAt(…, beam?)` (opt-in: near each light's axis, wide cones × wideShare; CPU twin `beamShare`); motes `beam`, `maxLight` (peak cap, hue kept), `density` (`moteCount`); dust 1.2 mm, 1.5 px, gain 4, cap 3, ×0.75, lamps ×0.05; NOTE: HMR re-creation reuses the compiled mote program, tune with full reloads; verified: `pnpm typecheck` ok, `vitest particles` 8/8, `playwright particles.spec` 4/4 (both renderers); screenshots p105b-inside-night-{bulb,torch}-webgl.png (no orbs)
- 2026-10-31T12:01 s3 done: `LocalLightDef.haze?` (getter, read each frame) → slot `userData.haze`; volumetric packs hazing lights first, scatter loop to `hazeCount` (particles still read all; no new variant); `lampDef` haze = !interior || camera in its room (`state.roomIndex`); `state().volumetric.hazed`; verified: `pnpm typecheck` ok, `pnpm lint` ok, vitest light-manager/volumetric/poi-interiors 33/33; runtime webgl outside at 22:00 rain: hazed 0, no warm haze before the house (p105b-front-night-rain-webgl.png vs p105-front-night-rain.png)
- 2026-10-31T12:08 s4 done: `priority.room` 6 (lamp in the camera's room; inside 3, outside 0.4); light manager moves/swaps holders whose pick changed slot kind at once (presence kept; fixed a latent stall where a newly shadow-picked lamp waited unlit), `freeSlot` loop (no closure alloc); `LocalLightDef.bareRangeM` (getter) eased linearly in unshadowed slots; interiors: × `bareRangeShare` 0.55 out of its room; verified: `pnpm check` green (124 files, 1037 tests); runtime Medium webgl: outside slot d 3.3 haze false (p105b-front-night-medium-webgl.png), inside d 6 haze true (p105b-inside-night-medium-webgl.png)
- 2026-10-31T12:27 s5 done: Playwright MCP, both renderers, PHC 22:00 rain: inside High/Medium (no orbs; p105b-inside-night-{bulb,torch}-webgl.png, -torch-webgpu, -medium-{webgl,webgpu}), outside High/Medium (hazed 0, no warm haze; p105b-front-night-{rain,medium}-{webgl,webgpu}.png vs p105-front-night-rain.png), junction streetlights hazed 2/2 (p105b-junction-streetlights-{webgl,webgpu}.png), drip spots at eaves only (gable 5.80 m not 7.25 ridge; slab 3.00 not 4.05 parapet; lean-to 2.30; p105b-eave-drips-day-webgpu.png); no hitch/compile walking in from the dhaba (?debug); perf:post 1920×1080 High particles ±0.06 ms (noise), volumetric WebGPU 1.00 out / 1.46 in, WebGL 0.89 / 1.38; docs §9.2–§9.4, §10.4; verified: `pnpm check` green (124 files, 1037 tests), playwright particles+rain+interiors+buildings+lighting 12/12, lightning+doors+slice 6/6
