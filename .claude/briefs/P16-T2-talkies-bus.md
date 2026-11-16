---
id: P16-T2-talkies-bus
task: P16.2
status: in_progress      # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"          # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-15
---

# Brief: Rajmahal Talkies and the bus stand (two POIs on the bazaar's edge)

## Goal
Finish the bazaar's first town space (GDD §4 Night 1, §6.2, §10, §13) with its two missing neighbours:
**Rajmahal Talkies** (`poi:talkies`, (−60, 30), a 24 m pad at +1 m), the town's single-screen cinema,
shut since the night of August 1986 with the last show's reel still on the projector (lobby and
booking office, the auditorium, the **projection room**), and **the bus stand** (`poi:bus-stand`,
(40, −60), a 26 m pad at −1 m), where the last bus down never left (a shelter, a booking booth with
a phone, the bus itself with its passengers still in their seats). Both are dressed, lit (mostly
dark), carry their Listeners, and expose the markers and spots the orchestrator scripts Night 1–2
against (a tale, a scare set piece, phones ringing across town). A third worker builds the Post
Office & Exchange and a fourth the PHC in parallel: stay inside your files.

## Read first
- `CLAUDE.md`; this brief's **Worktree setup**; memory notes below
- `docs/GDD.md` §4 (Night 1, Night 2), §6.2 (the POI table and the as-built dhaba/bazaar/mandir paragraphs: match their level of detail), §10 (the projectionist who looped a film; the bus conductor), §13 (palette, materials, period props: fictional brands only), §14 (cultural care)
- `docs/ARCHITECTURE.md` §10.4 (kit, prefabs, placement, doors, interiors, decals), §15 (AI: only the Listeners part)
- `src/content/pois/bazaar.ts` and `src/content/pois/dhaba.ts` (follow their patterns: buildings from the kit, pieces, props, lights, decals, markers, hide spots, spots), `src/content/schemas/prefab.schema.ts`, `src/content/buildings/kit.ts`
- `src/content/listeners/placements.ts`, `src/content/listeners/schema.ts` (the Listeners: hand placements in a POI's frame; the existing seeded `bus-stand` area fill)
- `src/content/world/layout.ts` (both pads; `road:highway` ends at the bus stand, `road:ghat-road` starts there, `road:phc-lane` starts at the talkies; the bazaar's 70 m pad around both: keep clear of the bazaar's buildings, its chowk and every carriageway)
- `scripts/blender/props.py` (helpers and conventions: `Kit`, `box`, `sweep`, `lathe`, materials) and `scripts/blender/vehicle.py` (the truck and sedan: your bus follows it), `docs/ASSETS.md` §2 (props), §5 (budgets)
- Run `pnpm world:preview --region -110,-110,110,110 --out <scratchpad>/town.png` first, and look at the site in the game (`?spawn=bazaar&time=12:00`).

## Worktree setup (you run in a git worktree)
- `assets-src/` is gitignored: `ln -s /Users/arunishrajput/Developer/02Projects/Dead-Signal/assets-src assets-src` in the worktree root before any build (don't commit the link).
- `pnpm` needs `--config.verify-deps-before-run=false` here (symlinked `node_modules`).
- Dev server: `pnpm --config.verify-deps-before-run=false dev --port 5181` with a throwaway Vite config (not committed, e.g. `vite.worktree.config.ts` importing the real one) that adds `/Users/arunishrajput/Developer/02Projects/Dead-Signal/node_modules` to `server.fs.allow`, or KTX2 textures 403.
- E2E: `playwright.config.ts` reuses any server on port 4173 (another tree's build!): run your spec with a throwaway config (copy, `PORT = 4181`, `reuseExistingServer: false`, its own `--outDir dist-test-4181`), not committed.
- Screenshots: **private headless Playwright scripts** (Chromium new-headless on the GPU, `--use-angle=metal` or the default; `?renderer=webgpu` and `?renderer=webgl`), not the Playwright MCP browser (it's shared with the orchestrator and two other workers). Close every browser you start.
- Builds: `pnpm assets:build --only <your ids>` so other outputs stay untouched; `git status` must show only your files.
- Memory notes: verify with **`pnpm check`** and read its exit code (`pnpm check > log 2>&1; echo $?`, never piped into `tail`); bare `tsc --noEmit` skips the app config.

## Files owned (ONLY these may be created or modified)
- `src/content/pois/talkies.ts` and `src/content/pois/bus-stand.ts` (stubs already registered in `content/pois/index.ts`: fill them)
- `src/content/listeners/talkies.ts` and `src/content/listeners/bus-stand.ts` (stubs already listed in `placements.ts`: fill them)
- `scripts/blender/props_town.py` (new: your props; import the helpers from `props.py` with `sys.path.insert(0, os.path.dirname(__file__))`, never edit `props.py`), `scripts/blender/vehicle.py` (only: add `--kind bus`)
- `assets/manifest.json` (**new `mdl/*` entries only, inserted directly after the `mdl/sedan-01` entry**, in one block), `assets/fetch.lock.json` (your entries), `public/assets/models/props/<your new files>`, `public/credits.json` and `src/generated/assets.ts` (regenerated by the build)
- `tests/e2e/talkies.spec.ts` (new, state-only)
- This brief (tick steps, Resume Log, the **As built** section)

Not yours: `docs/**` (write the GDD as-built paragraphs in this brief's **As built** section; the orchestrator folds them in), `PROGRESS.md`, `layout.ts` (if a pad truly needs to change, report it under Blockers), `placements.ts`, any schema, `content/interaction/**`, `content/narrative/**`, `content/radio/**`, other POIs. If the schema lacks something you need (a light colour, a hide-spot kind, a decal motif), work around it and report it under Blockers.

## Interfaces / contracts to honor
POI-local frames per `prefab.schema.ts`; enterable buildings at world yaws that are multiples of 90° (the builder checks; set nothing in the layout). Names below are the contract the orchestrator scripts against: exact ids.

**Rajmahal Talkies** (a 1960s single-screen cinema: lime-washed, a stepped parapet front, a marquee board):
- Rooms (all `enterable`): the **lobby** with the booking office (a ticket window, a desk, a phone) and a snack counter; the **auditorium** (wooden seat rows facing a screen on a low stage, a torn curtain; a balcony is optional); the **projection room** above the auditorium's back, reached by stairs (external `stairs` or a flight inside), its port window looking at the screen, the **projector** (35 mm, carbon-arc lamphouse) with a reel still on it, film cans on a shelf, a rewinding bench. Doors: `closed` (creaky) unless noted; none locked.
- Markers: `entrance` (outside the doors, facing them), `lobby`, `booking` (at the ticket window inside), `auditorium` (mid-aisle facing the screen), `screen` (on the stage, facing the seats), `back-row` (the back row's middle seat, where a transistor came on: put a `mdl/radio-transistor-01` on that seat), `projection-room`, `projector` (standing at the projector, facing it), `collectible-1` … `collectible-3` (resting spots on flat surfaces, y = the surface, for papers/tapes the orchestrator places).
- Spots (`interactables`): `projector` (kind `projector`), `phone` (kind `phone`, in the booking office). Unknown kinds are inert until the orchestrator gives them a verb: that's expected.
- At least one hide spot (an `almirah` in the booking office or the projection room).
- Lights: nearly all dead (`on: false` where a fitting exists); one lantern or weak bulb in the projection room; nothing lit in the auditorium (the torch does it).
- Decals: the marquee `राजमहल टॉकीज़ · RAJMAHAL TALKIES`, show times (`3 · 6 · 9`), ticket prices as written in 1986 (`बालकनी 5/- · स्टॉल 3/-`, no ₹ sign), `धूम्रपान निषेध`, 3–5 fictional 1986 film posters (reuse *Raat Ka Musafir*, *Do Phool*; add new titles), a calendar at August 1986 in the booking office. Fictional films and studios only; no real actors' names or likenesses.
- Listeners (`content/listeners/talkies.ts`): the last show's audience, **≤ 40** seated in the rows facing the screen (leave gaps; nobody in the aisle), 1–2 in the lobby, the projectionist standing at his projector; `floors` for the stage/raked parts if any; `radios: [the back-row transistor's point]`.

**The bus stand** (where the highway ends at the edge of town):
- A **shelter** (tin roof on posts, a bench), a small **booking booth** (enterable room: a window, a desk, a phone, a timetable board), a chai/paan kiosk (shut), a milestone or a destination board, and **the bus** (`mdl/bus-01`: a boxy 1980s hill-route bus, fictional operator, destination board `कालाघाट — देहरादून`, ≤ 6k triangles, one mesh per material, faces +Z like the truck) parked at the stand with its door open. The bus is a prop (not enterable); its collider a box (or two).
- Markers: `shelter`, `booth`, `bus-door` (outside the open door, facing it), `conductor` (beside the bus door, facing out to the road), `collectible-1`, `collectible-2`.
- Spots: `phone` (kind `phone`, in the booth).
- A hide spot (`woodpile` or `water-tank` by the booth).
- Listeners (`content/listeners/bus-stand.ts`): the passengers in their seats (**≤ 12**, `sit` at the bus's floor height inside its windows), 2–3 in the shelter. Say in the Resume Log whether `placements.ts`'s seeded `bus-stand` area fill should now go or shrink (the orchestrator edits that file).

**Budgets** (PRD §6.1; ASSETS §5): each POI's shell ≤ 20k triangles; props ≤ 3k triangles each (the bus ≤ 6k), group `world-core` unless an asset is heavy and single-POI (then `poi-talkies`/`poi-bus-stand` per the schema). **Draw calls are tight in town:** measure at the chowk (`?spawn=bazaar`, 22:00, `weather=storm`), looking north up the street, west toward the talkies and south toward the bus stand, on WebGL Low (≤ 120), Medium (≤ 200), High (≤ 300) and WebGPU High (≤ 400), **before and after** your POIs (`__DS__.perf()`, scene-pass draws, median of a few frames). Prefer reusing existing props and kit slots over new materials: each new prop model costs a draw in every pass it falls in (main + shadow cascades + lamps).

## Steps
- [x] s1. Site study: the world preview and screenshots at both pads (day); measure the chowk's draw calls before (as above); sketch the plan in the Resume Log (footprints, rooms, openings, the projection room's access, where the bus parks, the carriageways kept clear).
- [x] s2. Props in `scripts/blender/props_town.py` (+ `--kind bus` in `vehicle.py`): at least `mdl/projector-01` (with a reel), `mdl/film-cans-01`, `mdl/cinema-seats-01` (a row of 4–6 wooden folding seats), `mdl/bus-01`; others only if they earn their draw call. Manifest entries after `mdl/sedan-01`; `pnpm assets:validate`; `pnpm assets:build --only …`.
- [x] s3. `content/pois/talkies.ts`: the building(s), rooms, stairs, props, lights, decals, markers, spots, hide spot.
- [x] s4. `content/pois/bus-stand.ts`: the shelter, booth, kiosk, bus, decals, markers, spot, hide spot.
- [x] s5. The Listeners for both (`content/listeners/*.ts`); check them in the game during a broadcast (`__DS__.broadcast.start(1)` near each POI: they wake and move unseen; not stuck in walls or seats).
- [ ] s6. `tests/e2e/talkies.spec.ts` (state-only, `test.slow`, both renderers): at `?spawn=talkies` the talkies is built and near; the lobby, auditorium and projection room are rooms; the projection room is reachable (its door opens; standing in it puts the camera in its room); every contract marker and spot exists (`__DS__.buildings.poi('poi:talkies')`, `…('poi:bus-stand')`); no console errors.
- [ ] s7. Runtime check (private headless scripts, both renderers): screenshots at 12:00, 19:00 and 22:00 (and 22:00 in rain) outside each POI, inside the auditorium with the torch on, in the projection room, at the bus; the chowk's draw calls after; iterate on the look (floating props, z-fighting, light leaks, a garish palette: GDD §13). Write the **As built** paragraphs. `pnpm check` green.

## Acceptance criteria
- [ ] Both POIs stand on their pads, read as GDD §6.2/§13 by day, dusk and night on both renderers; `?spawn=talkies` and `?spawn=bus-stand` work; no console errors.
- [ ] Every contract marker and spot exists with the exact ids; the projection room is reachable on foot.
- [ ] The Listeners sit and stand where people were; they wake during a broadcast without sticking.
- [ ] Draw calls at the chowk within PRD §6.1 on every tier measured (numbers before/after in the Resume Log); triangles within budget.
- [ ] `pnpm check` exit 0; `pnpm assets:validate` passes; `tests/e2e/talkies.spec.ts` passes on both projects (with your throwaway config), plus `bazaar.spec.ts` still passes.

## Verification commands
```bash
pnpm --config.verify-deps-before-run=false check > /tmp/check-t2.log 2>&1; echo "exit $?"
pnpm --config.verify-deps-before-run=false assets:validate
pnpm --config.verify-deps-before-run=false exec playwright test -c playwright.worktree.config.ts tests/e2e/talkies.spec.ts tests/e2e/bazaar.spec.ts
```

## Out of scope
- Any story wiring: what the projector or the phones do, ghost broadcasts, tales, documents, items to pick up, triggers, scares (the orchestrator's).
- The bazaar's own file, other POIs, the layout, schemas, dependency changes, CI, docs, `PROGRESS.md`.

## Blockers
_(none)_

## As built
_(the GDD §6.2 paragraphs for both POIs, written like the dhaba's and the bazaar's)_

## Resume Log
- 2026-11-15T03:00 created by orchestrator
- 2026-11-15T05:10 s1 done: world preview (`--region=-110,-110,110,110`) and day screenshots at both pads (private headless Chromium, port 5181). Player yaw: 0 faces −z, 90 faces −x (markers use it); props/decals/Listeners face (sin y, cos y). Chowk draws BEFORE (scene pass, `?spawn=bazaar&time=22:00&weather=storm&nocreatures`, standing at (0,0), median of 15 frames; north yaw 180 / west-to-talkies yaw 116.6 / south-to-bus-stand yaw −33.7): WebGL Low 94/87/90 (≤120), Medium 156/146/152 (≤200), High 227/214/230 (≤300), WebGPU High 229/216/238 (≤400). `sunShadowM` is 40 m: POIs past it (both of mine, seen from the chowk) don't cast into the moon's cascades, so there they cost only their main-pass meshes. Plan, talkies (POI frame = world − (−60, 30), not turned): `road:phc-lane` comes in from the WNW to the centre (z ≈ −0.25 x), so the cinema stands south of it, its front east toward the chowk: the auditorium (yaw 90, 12 × 18, x −15…3, z −17…−5, one 7.5 m storey, `hall`, tin gable with its ridge E–W; the screen end west on a 0.6 m stage, 9 stall rows and a raised rear "balcony" of 2 rows; its door from the lobby on the north side, an exit door south by the stage, high shuttered vents) and the lobby (yaw 90, 12 × 6, x 3.23…9.23, its back wall's outside face against the auditorium's; storey 0 the lobby with a partitioned booking office in the SE corner, its ticket window on the facade; storey 1 the projection room, two ports through both walls on the hall's axis z −11; RCC roof, stepped parapet panels as free walls; an outside flight up the south wall to the projection room's door at its west end). A forecourt apron east of the facade; the centre (the spawn) stays clear, 4 m north of the hall. Bus stand (frame = world − (40, −60)): the highway's and the ghat road's ends meet at the centre (its south half), the perf route flies from the centre to the chowk (direction (−0.555, 0.832)), so the bus parks north of the centre facing west (yaw −90, x −2.5…7.1, z 5.8…8.2: ≥ 2.2 m off that line, clear of both carriageways), door side north onto a concrete platform under a tin lean-to shelter on posts with a back wall (z 9.6…13), the enterable booking booth (3 × 3, yaw 180) at its east end, the shut kiosk at its west end, a water tank behind the booth, a milestone by the highway's shoulder. Orchestrator note taken: the script is `scripts/blender/props-town.py` (the manifest's path regex).
- 2026-11-15T11:25 s2 done: `scripts/blender/props-town.py` (imports `props.py`'s helpers; `sys.dont_write_bytecode` so no `__pycache__`) builds `mdl/projector-01` (936 tris: pedestal, head and lens, carbon-arc lamphouse with chimney, lower magazine, the reel on its arm, film threaded), `mdl/film-cans-01` (1,140), `mdl/cinema-seats-01` (336: four folding seats on five cast-iron standards; seat tops 0.45 m, middles x ±0.26/±0.78), `mdl/screen-curtain-01` (776: pelmet 8.4 m, two pleated drapes, the right torn; hangs from its origin) and `mdl/rewind-bench-01` (612); `vehicle.py --kind bus` builds `mdl/bus-01` (2,932 tris) with `props.Kit`, so its materials are the shared `paint`/`metal`/`concrete`/`glass` (no new prop material names anywhere: no new draw batches). The asset build caps category `props` at 3k tris (`MODEL_TRI_BUDGETS`, schema not mine), so the bus is trimmed under 3k, not the brief's 6k. Six manifest entries after `mdl/sedan-01`, group `world-core`. verified: `pnpm assets:validate` → valid (137 entries); `pnpm assets:fetch/build --only …` → 6 built, no budget errors; `pnpm check` → exit 0.
- 2026-11-15T12:10 s3 done: `content/pois/talkies.ts` as planned. Rooms `poi:talkies/room:auditorium-0` (`hall`), `room:lobby-0` (lobby + booking office), `room:lobby-1` (the projection room, up the outside flight on the lobby's south wall to `door:projection`); doors `entrance`, `booking` (partition), `auditorium`, `exit`, `projection`, all closed, none locked. 44 seat rows (176 seats: 9 stall rows + 2 on a 0.45 m dais), the transistor on the back row's aisle seat (1.16, 0.92, −10.03), the torn curtain over the screen on a 0.6 m stage, every prop interior (no exterior prop batch at all). All markers, spots (`projector`, `phone`) and two almirah hide spots (booking office, projection room). Lights: four dead fittings and the projectionist's lantern. Ports and shuttered windows unglazed (the kit's pane is opaque; also saves the glass slot). Built stats (throwaway vitest, not committed): shell 2,671 tris (≤ 20k), interior 180, shell slots paint/masonry/concrete/wood/metal/tin, 170 colliders, 65 props. Curtain rebuilt as a cloth grid (the swept version tore into spikes), projector enamel darkened. Day/night screenshots both read (private headless Chromium). verified: `pnpm check` → exit 0 (222 files, 1,936 tests).
- 2026-11-15T12:40 s4 done: `content/pois/bus-stand.ts` as planned: the bus prop (yaw −90 at (2.3, 7), box collider, its destination board and the operator's name as board decals on its body), the platform with a tin lean-to on four iron posts and a faded-green back wall (stand board, routes board, a talkies poster), benches, two trunks, the booth (enterable `room:booth-0`, `door:booth` closed: ticket window, desk, phone, stool, timetable, calendar at August 1986), the shut tin kiosk, the milestone (`देहरादून 112`), the water tank behind the booth. No lamps (nothing was lit here; also no glow mesh). Markers `shelter`, `booth`, `bus-door`, `conductor`, `collectible-1/2`; spot `phone`; hide spot `water-tank`. Built stats: shell 914 tris, slots paint/masonry (pillar bases)/concrete/wood/metal/tin, 43 colliders, 10 props. Day screenshots read (door open, seats and wheel visible through the door and windows). verified: `pnpm check` → exit 0.
- 2026-11-16T09:20 s5 done: `content/listeners/talkies.ts`: 34 of the 176 seats (gaps, nobody in an aisle; the transistor's seat left empty), a customer at the snack counter, the booking clerk on his stool, the projectionist standing at his projector; floors for the halls (0.02), the stage (0.62) and the balcony's dais (0.47); `radios` the transistor's point. No projection-room floor: floors have no storeys (a moving shade takes the highest floor under it), so a 3.6 m floor over the lobby would lift the lobby's shades; the projectionist steps down to the ground when he moves (unseen). `content/listeners/bus-stand.ts`: the driver and 11 passengers sitting on the bus's floor (0.95) in its seats facing forward, two on the shelter's benches and one at the platform's edge, the clerk in the booth; floors the bus's and the platform's; `radios` the driver's transistor on the dashboard (no model). In the game (22:00, private headless WebGL): before the broadcast every shade sits at its seat's height (world y: stalls 1.02, balcony 1.47, projectionist 4.6; bus −0.05, platform −0.8, booth −0.98), silhouettes in the rows and in the bus's windows; after `__DS__.broadcast.start(1)` with the player outside facing away, 60–115 shades moving, positions on the ground or floors (no one left at a seat height off its seat), a grab in each run. **For the orchestrator (`placements.ts`): remove the seeded `bus-stand` area fill** (16 shades within 11 m of the centre): fills avoid building footprints and markers but not props, so they now stand in the bus, on the platform and across the bay; the hand placements replace it. The `highway-town` road fill's avoid circle (14 m round the centre) can stay. verified: `pnpm check` → exit 0.
