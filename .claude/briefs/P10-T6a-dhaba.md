---
id: P10-T6a-dhaba
task: P10.6
status: pending      # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: Bhola Dhaba (+ PCO booth, back room) and painted boards, posters and calendars

## Goal
The game's hub and first interior (GDD §3 Bhola Kaka, §4 Prologue, §6.2, §13): **Bhola Dhaba** at the highway junction (`poi:dhaba`, (−860, −720)), a 1997 hill-road dhaba under a **rusted tin roof**: an open-fronted eating hall with wooden benches and tables, a cooking counter (pressure stove, LPG cylinder, aluminium kettle, a tray of glasses), Bhola's transistor/CB radio on a shelf, a **back room** behind a door (where Bhola slept off 1986: charpai, tin trunk, almirah, a hurricane lantern), the **STD/PCO booth** beside it (a small glazed booth with a rotary phone and a painted "STD · PCO · ISD" board), a hand-pump, sacks, a charpai outside, the existing roadside sign and Gurnam's truck (P5.7) left where they are. Also the **painted surfaces** every POI needs: hand-painted Devanagari/English shop boards, fictional film posters and wall calendars with *generic* devotional-style art (abstract: a lotus, a sun, a lamp; never a deity's likeness: GDD §14), painted at load into a canvas atlas like the roadside signs and placed on walls by the prefab. It replaces the reverb placeholder box at the dhaba, and the PHC stand-in stops being the only POI in the world.

## Read first
- `CLAUDE.md`
- `docs/GDD.md` §3 (Bhola), §4 (Prologue), §6.2, §13 (visual direction, period props), §14 (cultural care)
- `docs/ARCHITECTURE.md` §10.2 (Roadside: the sign atlas, fonts), §10.4 (Kit, Prefabs, Placement and streaming, Doors, Interiors: everything as built)
- `src/content/schemas/prefab.schema.ts`, `src/content/pois/index.ts`, `src/content/pois/test-prefab.ts` (a full example), `src/content/buildings/kit.ts` (palette, dims)
- `src/game/world/sign-atlas.ts`, `src/game/world/roadside-meshes.ts` (how boards are painted with the bundled fonts and drawn), `src/content/world/roadside.ts` (the dhaba's sign and the truck: keep the dhaba clear of them and of the highway's carriageway)
- `src/content/audio/reverb.ts` (the `world:kalaghat` dhaba placeholder volume to delete once the rooms provide the reverb)
- `src/content/world/layout.ts` (the dhaba POI, its pad, the highway starting at the POI's centre, the spawn at the dhaba)
- Run `pnpm world:preview --region -930,-790,-790,-650 --out <scratchpad>/dhaba.png` to see the pad, the road and the slope before placing anything.

## Files owned (ONLY these may be created or modified)
- `src/content/pois/dhaba.ts` (new), `src/content/pois/index.ts` (register it)
- `src/content/schemas/prefab.schema.ts` (only: add `decals`: boards, posters and calendars on walls: `{ id?, kind: 'board' | 'poster' | 'calendar', position, yawDeg, sizeM: [w, h], lines?: [{ text, size }], art?: string /* a named generic motif */, paint?: Hex, interior: boolean }`) and its test (`src/game/buildings/prefab-schema.test.ts`)
- `src/game/buildings/prefab-expand.ts` (only: carry decals to world space)
- `src/game/world/poi-decals.ts` (new: the decal atlas painted at load with the bundled fonts, `font/kalam-bold-01` for hand-painted, `font/mukta-bold-01` for print; motifs drawn with canvas paths; weathered like the signs) and its test; wiring in `src/game/world/WorldBuildings.tsx` (one mesh per POI layer for all its decals; interior decals fade and cull with the interior)
- `src/content/audio/reverb.ts` (only: delete the dhaba placeholder volume, leaving the greybox's)
- `src/content/world/layout.ts` (only: the dhaba POI's `yawDeg`, if facing the hall to the road needs it; no pad, road or position changes without asking)
- `tests/e2e/dhaba.spec.ts` (new, state-only) and the existing `buildings`/`doors`/`interiors` specs only if they must learn about a second POI
- `docs/GDD.md` §6.2 (an "As built (P10.6)" line for the dhaba), `docs/ARCHITECTURE.md` §10.4 (a "Decals (P10.6)" sentence or two)

## Interfaces / contracts to honor
- Everything in POI-local metres per P10.2's frame; enterable buildings at a world yaw multiple of 90° (the builder checks).
- Keep the highway carriageway (7 m wide plus shoulders, starting at the POI's centre and running ENE), the roadside sign `sign:dhaba` and the truck clear; nothing on the spawn point (the POI centre) or the player's first steps toward the dhaba (layout spawn yaw −135°).
- Rooms: the eating hall (enterable, open front: a wide `shopfront` opening without a shutter, or pillars under a lean-to; it must still be a room for the ambience and reverb; tune its ambient scale if a half-open room reads wrong), the kitchen corner if separate, the back room (door from the hall, `state: 'closed'`, a creak), the PCO booth (enterable, a glazed door). Reverb spaces: `room` (back room, booth), the hall maybe `room` with less wet; say what you chose.
- Lights: bulbs over the tables, a tube light over the counter, the lantern in the back room (P10.5's lamp kinds).
- Markers: `hall`, `back-room`, `pco`, `door-back-room` (in front of the back-room door, facing it) for tests and P16's scripting; one hide spot (under the back room's charpai or behind the counter).
- Budgets: the dhaba's shell + interior within ASSETS §5 (a building shell ≤ 20k triangles); report draw calls at 20 m and inside on WebGL Medium (≤ 200 incl. everything else at the junction; it's the spawn area and the tightest place) and WebGPU High.

## Steps
- [ ] s1. Look at the site (world preview, a screenshot at the junction); sketch the plan in the brief's Resume Log (footprints, openings, where things go).
- [ ] s2. Decals: schema, expand, the atlas and meshes (`poi-decals.ts`) + unit tests (atlas packing, motif list, world placement).
- [ ] s3. `content/pois/dhaba.ts`: buildings, pieces, props (P10.7's), lights, markers, hide spot, decals (the PCO board, a calendar in the back room, a menu board "चाय ₹2 · दाल ₹8 · रोटी ₹1" style, a faded poster on the outside wall); delete the reverb placeholder.
- [ ] s4. `tests/e2e/dhaba.spec.ts` (state-only, `test.slow`, both renderers): at `?spawn=dhaba` the dhaba is built and near, the back-room door exists closed, opening it and stepping in puts the listener in a room with the room's reverb and the interior ambience; no console errors.
- [ ] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): screenshots at 12:00, 19:00 and 22:00 (clear) and at 22:00 in `weather=rain` from inside the hall looking out, both renderers; walk in through the back-room door (it creaks); draw calls as above. Iterate on anything that looks wrong (floating, z-fighting, lighting leaks, a dull or garish palette: GDD §13). Docs; `pnpm check` green.

## Acceptance criteria
- [ ] The dhaba stands at the junction, reads as GDD §6.2/§13 at day, dusk and night on both renderers, no console errors; `?spawn=dhaba` works.
- [ ] Rain stops inside, the reverb changes in the back room, the back-room door opens and creaks (exit demo part).
- [ ] Decals painted (Devanagari renders correctly), placed, culled with the interior when inside.
- [ ] Budgets measured and within PRD §6.1; `pnpm check` and the dhaba/buildings/doors/interiors specs pass.

## Verification commands
```bash
pnpm check
pnpm test -- decals prefab
pnpm exec playwright test tests/e2e/dhaba.spec.ts tests/e2e/buildings.spec.ts tests/e2e/doors.spec.ts tests/e2e/interiors.spec.ts
```

## Out of scope
- The bazaar and the mandir (next briefs); the phone ringing, the CB set's voice, the kettle's steam (P11/P15/P16); new props or kit pieces (if the dhaba needs one, report it).
- Moving roads, pads, the sign or the truck; dependency changes; `PROGRESS.md`.

## Blockers
_(none)_

## Resume Log
- 2026-10-31T06:40 created by orchestrator
