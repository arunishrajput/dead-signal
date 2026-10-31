---
id: P10-T6a-dhaba
task: P10.6
status: done         # pending | in_progress | done | blocked | abandoned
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
- [x] s1. Look at the site (world preview, a screenshot at the junction); sketch the plan in the brief's Resume Log (footprints, openings, where things go).
- [x] s2. Decals: schema, expand, the atlas and meshes (`poi-decals.ts`) + unit tests (atlas packing, motif list, world placement).
- [x] s3. `content/pois/dhaba.ts`: buildings, pieces, props (P10.7's), lights, markers, hide spot, decals (the PCO board, a calendar in the back room, a menu board "चाय ₹2 · दाल ₹8 · रोटी ₹1" style, a faded poster on the outside wall); delete the reverb placeholder.
- [x] s4. `tests/e2e/dhaba.spec.ts` (state-only, `test.slow`, both renderers): at `?spawn=dhaba` the dhaba is built and near, the back-room door exists closed, opening it and stepping in puts the listener in a room with the room's reverb and the interior ambience; no console errors.
- [x] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): screenshots at 12:00, 19:00 and 22:00 (clear) and at 22:00 in `weather=rain` from inside the hall looking out, both renderers; walk in through the back-room door (it creaks); draw calls as above. Iterate on anything that looks wrong (floating, z-fighting, lighting leaks, a dull or garish palette: GDD §13). Docs; `pnpm check` green.

## Acceptance criteria
- [x] The dhaba stands at the junction, reads as GDD §6.2/§13 at day, dusk and night on both renderers, no console errors; `?spawn=dhaba` works.
- [x] Rain stops inside, the reverb changes in the back room, the back-room door opens and creaks (exit demo part).
- [x] Decals painted (Devanagari renders correctly), placed, culled with the interior when inside.
- [x] Budgets measured and within PRD §6.1; `pnpm check` and the dhaba/buildings/doors/interiors specs pass.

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
- (follow-up, not blocking) The creak is P10.4's 45 % chance per opening (seeded; it creaked on the MCP walk-in); a door that always creaks needs a per-door option in the doors schema and `door-audio.ts` (not this brief's files). The booth's door is a plank leaf: the kit has no glazed leaf.
- (not blocking this brief) `tests/e2e/reverb.spec.ts` › 'entering the dhaba changes the reverb' teleports to the deleted placeholder volume's spot (−855.5, −701.5) and expects `room`; with the dhaba built that spot is the verandah (`valley`), and `__DS__.level.castDown` inside any room hits its roof. The spec is outside this brief's files. Suggested fix (orchestrator): teleport to `__DS__.buildings.poi('poi:dhaba').markers['back-room']` (feet, no castDown) and expect `room`; the hall's marker `hall` gives `town`.

## Resume Log
- 2026-10-31T06:40 created by orchestrator
- 2026-10-31T07:20 s1 site + plan. Site: the pad is flat at 43.6 m (r 40); highway centreline from C (−860, −720) heading ≈ (0.92, 0.39), 6 m to the shoulder edge; `sign:dhaba` at (−853.2, −706.9), truck at (−835.3, −698.1) (≈ 8 m long along the road); spawn yaw −135° looks at (0.71, 0.71): the road ahead-left, the sign ahead-right. **Plan:** the POI turned `yawDeg: 180` (layout.ts) so prefab-local +z (fronts) faces world −z (the road) and local = (−860 − wx, −720 − wz). Everything north of the sign, west of the truck:
  - **Hall** `[−12, 0, −25]`, 8 × 6 (world x −856…−848, z −701…−695), mint lime-wash, tin lean-to eaves front 10°; front: two 3.15 m shopfronts (no shutter) round a 0.5 m pier; back wall: a 1.1 m frameless open doorway (bx 2.5) to the back room + a barred window; west wall: barred window; east wall: barred window. Reverb `town` (open-fronted: slap-back, wet 0.18). Inside: the tea counter (stove + kettle, glass tray) behind the east opening, LPG cylinder, a shelf on the east wall with Bhola's radio, sacks in the back corner, three tables with six benches, two bulbs, a tube over the counter.
  - **Verandah**: a free concrete slab (top 0.05, dry) 8 × 2.5 before the front, a free tin lean-to (yaw 180, low edge over three 0.14 m wooden posts at z −16.65, 2.35 m; meets the wall at 2.75, under the hall's eave), a bench and two stools.
  - **Back room** `[−10, 0, −28.23]`, 4 × 3, its front wall's outside face touching the hall's back wall (no coplanar visible faces), storey 2.6, tin lean-to eaves back (overhang 0.2: stays inside the hall's wall); door `back-room` 0.9 m closed, right hinge (in the hall doorway, 0.1 m clear each side so the leaf never clips); a stone sill slab fills the 0.23 m between the two walls. Reverb `room`. Charpai (hide spot under it), almirah, tin trunk with the hurricane lantern (lamp), stool, a calendar stuck at August 1986.
  - **PCO booth** `[−14.1725, 0, −21]`, 2 × 2, half-brick walls (outside faces touch the hall's east wall), ochre, 2.7 m, flat RCC roof with a low parapet; front: a 0.9 m door (open) + glazed window, east side: a 1.4 m glazed window (the kit has no glazed leaf: plank door). Reverb `room`. Table, rotary phone, stool, a bulb, a 1997 calendar; the yellow `STD · ISD · PCO` board over the door.
  - **Outside**: hand-pump + water drum and a charpai on the west side, a bicycle by the booth; a faded 1986 film poster on the hall's west wall (seen from the spawn), another on the back room's west wall; a `चाय` board on the front pier; a menu board on the hall's back wall (prices as `2/-`: the ₹ sign is from 2010).
  - Markers `hall`, `back-room`, `pco`, `door-back-room` (hall side, facing the door), `front`; interactables `phone`, `radio`.
- 2026-10-31T16:25 s2 done: `decals` in the prefab schema (+ `DECAL_MOTIFS` lotus/sun/lamp/moon/rose/tea, `DECAL_KINDS`, an optional calendar `month: 'YYYY-MM'` that draws the month's name and day grid, `PREFAB_DEFAULTS.decals`: gap 4 mm, boards 25 mm, 200/300/400 px/m, atlas ≤ 4096); `expandPrefab` emits world `decals` (key `decalKey`: EntityId or `#index`); `poi-decals.ts`: shelf packing into the smallest power-of-two atlas, kind painters (boards Kalam on enamel + rust, posters torn via alpha, calendars with a nail hole), six path-drawn motifs, one geometry per layer (paper quads, board planks), a shared material (atlas alpha + Bayer fade mask, wet × userData.wet); WorldBuildings loads the two fonts, paints the atlas before the warm-up (stand-in compiled), hangs a shell and an interior decal mesh per POI, `__DS__.buildings.decals()`; `standIn` shifts decals; verified: `pnpm check` → 125 files, 1049 tests passed
- 2026-10-31T16:50 s3 done: `content/pois/dhaba.ts` per the s1 plan, revised on sight: the hall's roof a tin **gable** (ridge along the road; a lean-to read as a flat box from the road), the back room 2.3 m so its lean-to stays under the hall's back eave, the oil drum dropped (it drew white), a kettle/glasses/spare stove on the rack. 8 decals (PCO board, tea board, two 1986 posters, menu, three calendars), 5 lamps, markers `front`, `hall`, `door-back-room`, `back-room`, `pco`, hide spot under the back-room charpai, interactables phone/radio/kettle; POI `yawDeg: 180`; the reverb placeholder deleted. Built: 24 pieces, 1,740 kit + ~14.8k prop triangles, 88 colliders, 3 rooms (hall `town`, back room and booth `room`), 2 doors, 4 shelters; atlas 1024 px, Kalam + Mukta. Draw calls (median, scene pass): WebGL Medium spawn 162–169, 20 m 176–179, inside 161–193 (12:00, 22:00, 22:00 rain); WebGPU High spawn 245–264, 20 m 243–261, inside 260–304. **Breaks `tests/e2e/reverb.spec.ts` ('entering the dhaba')**: it teleports to the old placeholder box at (−855.5, −701.5), now 0.5 m outside the hall's front wall (and `level.castDown` would land on a roof anywhere inside); not owned: see Blockers. verified: `pnpm check` → 125 files, 1049 tests passed; Playwright MCP screenshots both renderers
- 2026-10-31T17:20 s4 done: `tests/e2e/dhaba.spec.ts` (state-only, `test.slow`, both renderers; default spawn at 22:00 in rain): built and near at play, no props missing; decals ready with Kalam/Mukta, 4 shell + 4 interior in 2 meshes, both families pass `document.fonts.check` for `भोला ढाबा`; 3 rooms, 3 volumes, ≥ 4 shelters, 5 lamps; back-room door closed, booth door open; in the hall `room:hall-0`, space `town`, rain sheltered, interior drawn; facing the back-room door the use ray aims it, `interact` opens it, a walk through puts the camera in `room:back-room-0` with reverb `room` and the interior bed > 0.9; the booth is `room:pco-0`; no console errors. verified: `pnpm exec playwright test tests/e2e/dhaba.spec.ts` → 2 passed (webgl 1.1 m, webgpu 17 s); `CI=1 … --project=webgl` → 1 passed (54 s); with buildings/doors/interiors: all pass, but 4 parallel WebGL world loads sit at the 60 s load timeout (one timed out in 2 of 3 runs; an A/B at 099a051 with four WebGL world specs runs equally close: 54–60 s), so not a regression from the dhaba
- 2026-10-31T17:45 s5 done: Playwright MCP (dev, port 5180), both renderers: 12:00, 16:00, 19:00, 22:00 clear and 22:00 rain from inside the hall looking out; the back-room door opened by `use` (open + creak played), in the back room reverb `room`, interior ambience 1.0, the 1986 calendar legible; the booth's board and phone, the menu's Devanagari correct; console 0 errors. Iterated: gable hall roof, lower back room, oil drum out, rack dressed, west poster 0.7 × 1 m and less bleached (poster fade 0.22). Interior (furniture, inside decals) dissolves out past 25 m (P10.5 portal range) even through the open front: barely visible at that distance. Docs: GDD §6.2 "As built (P10.6)", ARCHITECTURE §10.4 "Decals (P10.6)" (+ `POI_PREFABS` note). `reverb.spec.ts` 'entering the dhaba' fails as predicted (see Blockers); ambience/footsteps/lightning specs pass. verified: `pnpm check` → 125 files, 1049 tests passed
