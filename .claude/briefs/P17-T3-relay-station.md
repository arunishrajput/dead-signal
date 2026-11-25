---
id: P17-T3-relay-station
task: P17.4
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: worktree-agent-a1622b674182c6839 # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-19
---

# Brief: the relay station, the staff quarters, and Sharda behind the glass

## Goal
Build Night 5's places (GDD §2.3, §3, §4 Night 5 and Night 4's memory, §5, §6.2, §13): **the Jan Vani
Kalaghat relay station** (`poi:relay-station`, (100, 760), its 40 m pad at +120 m on the north ridge:
today only its chained gate stands, built in P16.3; **keep it**) grown into the whole compound round
the 120 m mast's foot: the transmitter hall, the generator room, the control room and **the studio
behind its glass**, the manager's office; and **the staff quarters** (`poi:staff-quarters`, (40, 690),
a 30 m pad at 113.2 m on the service road just below the station), a row of quarters where the Negis
lived (**Vikram's height marks on a doorframe**, his mother's voice on a birthday tape). Also **Sharda's
figure in two still poses** for the memory of 1986, when a fevered nine-year-old Vikram sees his mother
behind the studio glass reading the town's names, and she puts a finger to her lips. The climax of the
game happens here: everything dead since 1986 (no power, the station's clocks stopped), until Vikram
starts the generator. Two other workers build the haveli and Kaal Ghat in parallel: stay inside your
files.

## Read first
- `CLAUDE.md`; this brief's **Worktree setup**; the memory notes below
- `docs/GDD.md` §2.3 (1952 the station, 1981 Mohan Negi falls from the mast, 1984–86 Sharda on *Aadhi Raat*, Shravan Amavasya 1986), §3 (Vikram, Sharda, Dinesh), §4 (Night 4's memory, Night 5 "Aadhi Raat"), §5 (the endings: A's sabotage at the transmitter, B's microphone, C's memorial), §6.2 (the POI table and the as-built paragraphs: match their level of detail), §13 (period props), §14
- `docs/ARCHITECTURE.md` §10.4 (kit, prefabs, placement and streaming, doors, interiors, decals), §11 "Night 1's machinery" (the mast: `content/tuning/mast.ts`, `game/world/mast-meshes.ts`)
- `src/content/pois/relay-station.ts` (**the gate you extend: its pieces, prop, decal and `gate` marker keep their ids and places**), `post-exchange.ts` (an office block with an upstairs, a switchboard, period equipment), `phc-hostel.ts` (a row of rooms on a verandah), `src/content/schemas/prefab.schema.ts`, `src/content/buildings/kit.ts`
- `src/content/listeners/phc-hostel.ts`, `src/content/listeners/schema.ts`
- `src/content/world/layout.ts` (both pads; `road:ridge-service` **runs through the staff quarters' pad** ((190, 590) → (40, 690) → (−30, 715)) and on to the gate: keep its carriageway (4.5 m) and shoulders (1.5 m) clear; the Deep Sthaan `poi:sthaan-relay-gate` at (3.2, 697.5) stays clear too)
- `src/content/tuning/mast.ts` (**the mast's foot: the station's POI + (0, 14), a 7 m square base, legs at local (±3.5, 14 ± 3.5)**)
- `scripts/blender/props.py`, `scripts/blender/props-post.py` (period equipment on the helpers), `scripts/blender/chudail.py` (**a figure made from Quaternius's CC0 base character, fetched by the asset pipeline**: the pattern for Sharda), `docs/ASSETS.md` §2, §5
- `.claude/briefs/P16-T4-post-exchange.md` (a finished brief of the same kind)
- First: `pnpm world:preview --region=-20,640,170,820 --out <scratchpad>/relay.png`, and look at both sites in the game (`?spawn=relay-station&time=12:00`, `?spawn=staff-quarters&time=12:00`).

## Worktree setup (you run in a git worktree)
- `assets-src/` is gitignored: `ln -s /Users/arunishrajput/Developer/02Projects/Dead-Signal/assets-src assets-src` in the worktree root before any build (don't commit the link).
- `pnpm` needs `--config.verify-deps-before-run=false` here (symlinked `node_modules`).
- Dev server: `pnpm --config.verify-deps-before-run=false dev --port 5183` with a throwaway Vite config (not committed) that adds `/Users/arunishrajput/Developer/02Projects/Dead-Signal/node_modules` to `server.fs.allow`, or KTX2 textures 403.
- E2E: `playwright.config.ts` reuses any server on port 4173 (another tree's build!): run your spec with a throwaway config (copy, `PORT = 4183`, `reuseExistingServer: false`, `--outDir dist-test-4183`), not committed.
- Screenshots: **private headless Playwright scripts** (Chromium new-headless on the GPU; `?renderer=webgpu` and `?renderer=webgl`), not the Playwright MCP browser (shared with the orchestrator and two other workers). Close every browser you start.
- Builds: `pnpm assets:build --only <your ids>`; `git status` must show only your files.
- Memory notes: verify with **`pnpm check`** and read its exit code (`pnpm check > log 2>&1; echo $?`, never piped into `tail`); bare `tsc --noEmit` skips the app config. Commit after every step (`[P17.4/sN]`).

## Files owned (ONLY these may be created or modified)
- `src/content/pois/relay-station.ts` (extend it), `src/content/pois/staff-quarters.ts` (stub already registered: fill it)
- `src/content/listeners/relay-station.ts`, `src/content/listeners/staff-quarters.ts` (stubs already listed in `placements.ts`: fill them)
- `scripts/blender/props-relay.py` (new: the station's and the quarters' props; helpers from `props.py` via `sys.path.insert(0, os.path.dirname(__file__))` and `sys.dont_write_bytecode = True`; never edit `props.py`), `scripts/blender/sharda.py` (new: her two poses)
- `assets/manifest.json` (**new entries only, inserted directly after the `mdl/bicycle-post-01` entry**, in one block), `assets/fetch.lock.json` (your entries), `public/assets/models/props/<your new files>` (and `models/creatures/` or wherever `mdl/chudail-01` lives, for Sharda), `public/credits.json` and `src/generated/assets.ts` (regenerated by the build)
- `tests/e2e/relay-station.spec.ts` (new, state-only; the existing `night1.spec.ts` must keep passing: it walks to the gate)
- This brief (tick steps, Resume Log, the **As built** section)

Not yours: `docs/**` (write the GDD as-built paragraphs in this brief's **As built** section), `PROGRESS.md`, `layout.ts` (report a needed pad change under Blockers), `content/tuning/mast.ts` and `game/**` (the mast and its ladder are the orchestrator's), `placements.ts`, any schema, `content/interaction/**`, `content/items/**`, `content/narrative/**`, `content/radio/**`, `content/documents/**`, other POIs. If the schema lacks something (a glazed partition, a light kind, a decal motif), work around it and report it under Blockers.

## Interfaces / contracts to honor
POI-local frames per `prefab.schema.ts` (both unturned: local = world axes); enterable buildings at world yaws that are multiples of 90°. **Exact ids below: the orchestrator scripts Night 5, the memory and the endings against them.** The power is dead: every light is registered `on: false` (the orchestrator switches them on when the generator runs).

### The relay station (`poi:relay-station`)
A 1950s Jan Vani government station: lime-washed brick and concrete in cream with a faded green band, flat RCC roofs with parapets, steel-framed windows, the compound wall (the gate's 2.2 m masonry wings) carried round the pad. **Keep the mast's foot clear**: no building, wall or prop within local x −7 … +7, z 7 … 21 (the 7 m base square plus 3.5 m), except **a low fence round the base** (chain-link or iron railing) with an opening on its **south side** (x −1 … +1 at z 10), where the orchestrator puts the ladder up the mast's south face. Around the pad: the yard, a water tank, a floodlight pole, a cable trench from the transmitter hall to the mast's foot.
- **Doors** (ids exact): `wicket` (a pedestrian door in the compound wall beside the gate, **`locked`, key `item:key-relay-gate`**: Night 5's way in; the chained gate stays shut), `station` (the building's main door, `closed`), the rest `closed`, creaky, none locked.
- **Rooms** (all `enterable`): the **transmitter hall** (`transmitter-hall`: a high room, a row of tall grey steel transmitter cabinets with meters, dials and valve windows, the big **HT switch** on its panel, a desk with the night engineer's logbook and a cassette recorder, a wall clock stopped at 12, the feeder's trench toward the mast), the **generator room** (`generator-room`, with a door to the yard: a heavy single-cylinder diesel generator on its plinth with two flywheels, a crank boss, an exhaust pipe up through the roof and a fuel day-tank on a bracket with a filler cap; empty diesel drums; a workbench; the starting handle hangs on a hook), the **control room** (`control-room`: a mixing desk, two tape machines, a tape rack, and a **window of glass in the wall between it and the studio**), the **studio** (`studio`: small, acoustic-tiled walls, a table with the **microphone**, a chair at it facing the glass, papers on the table, a red `ON AIR` lamp and a board `प्रसारण · ON AIR` over its door), the **manager's office** (`office`: Dinesh's desk, a wire tray, a steel almirah, a calendar at August 1986, a Jan Vani wall map), a corridor with a notice board, a record library (shelves of tape boxes) if it fits.
- **Spots** (ids and kinds exact): `transmitter` (kind `transmitter`, at the HT switch), `engineer-tape` (kind `tape-player`, the cassette recorder on the engineer's desk), `generator` (kind `generator`, at the crank boss), `fuel-tank` (kind `fuel-tank`, at the day-tank's filler), `mic` (kind `mic`, at the microphone).
- **Items:** `{ id: 'crank', item: 'item:crank-handle' }` on its hook (or the bench below it) in the generator room.
- **Lights** (all `on: false`; ids exact): `hall-1`, `hall-2` (tubes in the transmitter hall), `generator-1` (a bulb), `control-1`, `studio-1`, `on-air` (a small red bulb over the studio's door, `color` red, `interior: true`), `office-1`, `corridor-1`, `yard-1` (the floodlight, `interior: false`).
- **Hide spots:** `almirah` (in the office), `water-tank` (in the yard).
- **Markers** (ids exact; `gate` already exists): `wicket` (outside the wicket, facing it), `yard` (the yard's middle, inside), `station-door` (outside the main door, facing it), `transmitter-hall`, `transmitter` (standing at the HT switch, facing it), `generator-room`, `generator` (standing at the crank boss, facing it), `fuel-tank` (at the filler, facing it), `control-room`, `glass` (**in the control room at the window, facing through it into the studio**: where the boy sees his mother), `studio` (inside the studio, facing the table), `mic` (standing behind the chair, facing the microphone), `sharda` (**her chair at the microphone: the floor point under the chair's seat, its yaw facing the glass**: the orchestrator places her figure here), `office`, `ladder-foot` (just outside the fence's south opening, facing the mast, +z), `collectible-1` … `collectible-6` (resting spots on flat surfaces, y = the surface: the engineer's desk, the workbench, the mixing desk, the studio table, the office desk, a shelf in the library or corridor).
- **Listeners** (`content/listeners/relay-station.ts`, ≤ 12): Hariprasad the night engineer at the transmitter desk, a peon on the corridor bench, the announcer's assistant at the mixing desk, the watchman inside the gate; **nobody in the studio** (her chair stays empty).

### The staff quarters (`poi:staff-quarters`)
A row of three or four single-storey type-II quarters for the station's staff along the road (each a front room, an inner room and a kitchen, a small verandah, a slate or tin roof, lime-wash in fading blue or green), a tin shed, clotheslines, a hand-pump. **The Negis' quarter** among them.
- **Doors** (ids exact): `negi` (the Negis' front door, `closed`), `pande` (the neighbour's, `closed`), `shed` (the shed's, `closed`), one quarter's door `locked` with no key (shut up long before 1986); the rest `closed`.
- **Rooms** (`enterable`): the Negis' **front room** (`negi-home`: a cot, a shelf where a radio once stood, a steel almirah, a framed photograph, a calendar at August 1986, his father's lineman's tools on a hook), **inner room** (whose **doorframe carries the height marks**: a thin decal of pencil lines with a child's ages and years, `७ · १९८४`, `८ · १९८५`, `९ · १९८६`, at about 1.15, 1.22 and 1.30 m, on the frame's face toward the front room), **kitchen** (a two-in-one cassette player on a shelf); the neighbour's front room (`pande-home`: a radio on a shelf, a cot); the shed (`shed`: junk, a woodpile).
- **Spots:** `height-marks` (kind `height-marks`, on the doorframe at the marks), `birthday-tape` (kind `tape-player`, the Negis' kitchen cassette player), `radio` (kind `radio`, the neighbour's set).
- **Items:** `{ id: 'gate-key', item: 'item:key-relay-gate' }` on a nail by the Negis' front door (their father's station keys), `{ id: 'diesel', item: 'item:diesel' }` in the shed.
- **Lights:** all `on: false`.
- **Hide spots:** `almirah-home` (kind `almirah`, the Negis' front room), `under-charpai-home` (kind `under-charpai`, their inner room's cot), `woodpile` (in the shed).
- **Markers:** `entrance` (on the road before the row, facing it), `negi-door` (outside their door, facing it), `negi-home`, `height-marks` (standing before the doorframe, facing the marks), `negi-kitchen`, `pande-home`, `shed`, `collectible-1` … `collectible-4` (the Negis' shelf, the inner room's trunk or table, the kitchen shelf, the neighbour's table).
- **Listeners** (`content/listeners/staff-quarters.ts`, ≤ 10): Lakshmi Pande by her radio, neighbours on verandahs; **no one** in the Negis' quarter (his mother was at the studio; he was in the PHC).

### Sharda's two poses (`scripts/blender/sharda.py`)
Two static models (posed and applied, no rig), **`mdl/sharda-mic-01`** (seated at a table, head bowed over her papers, one hand flat on them, the other near the microphone) and **`mdl/sharda-hush-01`** (seated, looking up and straight ahead through the glass, the right index finger raised to her lips), from one of Quaternius's CC0 Universal Base Characters (fetched like `mdl/chudail-01`; a different base from hers): a woman of about 35, 1.6 m, warm brown skin (vertex colours), hair in a low bun, a small bindi, a cotton sari of 1986 in a muted colour (indigo or maroon, a thin contrasting border, the pallu over her left shoulder; draped like the Chudail's but clean and whole), a steel wristwatch. **No chair in the model**: the origin at the floor point under her seat (seat height 0.46 m), facing +z (toward the glass). ≤ 12k triangles each; materials as you need (≤ 2 per model); group `world-core`. She is seen only through the glass at night by the studio's lamp: reads at 3–5 m.

### Props and budgets
- **Props** (`scripts/blender/props-relay.py`, ids exact where named): `mdl/transmitter-01` (a cabinet: grey steel, meters, valve windows; place several), `mdl/ht-switch-01` (the big switch handle on its panel), `mdl/generator-diesel-01` (the engine with flywheels, crank boss, exhaust stub and day-tank), `mdl/mixing-desk-01`, `mdl/tape-machine-01`, `mdl/microphone-01` (a 1980s desk microphone on its stand), `mdl/on-air-lamp-01` if it earns its draw, `mdl/diesel-drum-01`; reuse `phone-desk-01`, `almirah-post-01`, `relay-rack-01`, `table`, `bench`, `radio-transistor-01`, `tin-trunk-01`, `charpai`, `woodpile-01`, `hand-pump-01`, `water-tank-01` first.
- **Budgets** (PRD §6.1; ASSETS §5): each building's shell ≤ 20k triangles; props ≤ 3k each (the generator ≤ 5k, Sharda's poses ≤ 12k); group `world-core` unless heavy and single-POI (then `poi-relay-station`). Measure draw calls (`__DS__.perf()`, scene-pass draws with shadow maps, median of a few frames; `?time=22:00&weather=storm`, torch on, lightning held) at the `wicket` looking into the yard and up at the mast, in the transmitter hall, in the control room looking through the glass, and at the quarters' `entrance`, on WebGL Low (≤ 120), Medium (≤ 200), High (≤ 300) and WebGPU High (≤ 400). The mast draws a lattice and its lights already: count it as part of the view.

## Steps
- [x] s1. Site study: the world preview and day screenshots at both pads; the gate as built, the mast's foot, where the road arrives; the quarters' pad and the road through it; the plan in the Resume Log (the compound, the building's rooms and doors, the glass, the yard; the row of quarters, the Negis' rooms).
- [ ] s2. Sharda: `scripts/blender/sharda.py`, its manifest entries, fetched and built; Blender renders of both poses checked.
- [ ] s3. Props in `scripts/blender/props-relay.py`; manifest entries after `mdl/bicycle-post-01`; `pnpm assets:validate`; `pnpm assets:build --only …`.
- [ ] s4. `content/pois/relay-station.ts`: the compound wall and the wicket (the gate kept), the building, the rooms, the glass, the fence round the mast's foot; props, lights, decals, markers, spots, the crank handle.
- [ ] s5. `content/pois/staff-quarters.ts`: the row, the Negis' rooms and the height marks, the shed; props, decals, markers, spots, the key and the diesel.
- [ ] s6. The Listeners (both files); check them during a broadcast (`__DS__.broadcast.start(5)` in the yard): they wake and move unseen, not stuck. Check `night1.spec.ts` still passes (it walks to the gate).
- [ ] s7. `tests/e2e/relay-station.spec.ts` (state-only, `test.slow`, both renderers): at `?spawn=relay-station` it's built and near; its rooms are rooms; `wicket` is locked and opens with `item:key-relay-gate` given by `__DS__`; at `?spawn=staff-quarters` too; every contract marker, spot, light and item exists; a teleport to each room's marker puts the player in it; no console errors.
- [ ] s8. Runtime check (private headless scripts, both renderers): screenshots at 12:00, 19:00, 22:00 (and 22:00 in a storm): the compound from the road and the wicket, the mast's foot and its fence, the transmitter hall, the generator, the control room through the glass, the studio, the office; the quarters from the road, the Negis' front room, the height marks (legible by torchlight from 1 m), the shed; Sharda's poses placed at `sharda` by a private debug script (not committed) to check scale and place behind the glass from `glass`; the draw calls; iterate on the look (GDD §13). Write the **As built** paragraphs (the relay station, the staff quarters, Sharda's figure). `pnpm check` green.

## Acceptance criteria
- [ ] Both places stand on their pads and read as GDD §4, §6.2, §13 by day, dusk and night on both renderers; `?spawn=relay-station` and `?spawn=staff-quarters` work; the gate as P16.3 built it; no console errors.
- [ ] Every contract id exists exactly (doors, rooms, spots, items, lights, hide spots, markers); the mast's foot is clear but for its fence; the wicket opens with the key.
- [ ] The Listeners wake during a broadcast without sticking; `night1.spec.ts` still passes.
- [ ] Draw calls within PRD §6.1 on every tier measured (numbers in the Resume Log); triangles within budget.
- [ ] `pnpm check` exit 0; `pnpm assets:validate` passes; `tests/e2e/relay-station.spec.ts` passes on both projects (throwaway config).

## Verification commands
```bash
pnpm --config.verify-deps-before-run=false check > /tmp/check-t3.log 2>&1; echo "exit $?"
pnpm --config.verify-deps-before-run=false assets:validate
pnpm --config.verify-deps-before-run=false exec playwright test -c playwright.worktree.config.ts tests/e2e/relay-station.spec.ts tests/e2e/night1.spec.ts
```

## Out of scope
- What the spots do (the generator's puzzle, the transmitter's sabotage, the microphone, the tapes, the height marks' reading), the mast's ladder and the climb, the memory's 1986 town, showing Sharda, the documents, tales, triggers, stations (the orchestrator's).
- Other POIs, the layout, the mast, schemas, items, dependency changes, CI, docs, `PROGRESS.md`.

## Blockers
_(none)_

## As built
_(the worker writes the GDD §6.2 paragraphs here: the relay station, the staff quarters; and a short one on Sharda's figure)_

## Resume Log
- 2026-11-19T02:30 created by orchestrator
- 2026-11-25T10:00 s1 done: site study. Preview `--region=-20,640,170,820`; terrain sampled on a 4 m grid (scratch script over `terrainSpecOf`): the relay pad is flat (0.0) over x −36…36, z −36…32 (NW corner rises from (−36, 24), the SW drops past (−32, −28): the existing south wing's end (−32.5, −29) stands ~0.6 m over the ground); the quarters pad is flat over x −24…24, z −24…28. Day screenshots (WebGL, 12:00) at both: the gate's wings and posts, the drive to the pad's centre, the mast; the quarters' road. `planRoadside`: **a power pole stands inside the compound at (−17.15, −0.29)** (the ridge line's last, 5.3 m north of the drive's centreline, wires west over `wall-north` at ~8 m) and at the quarters at (24.43, −17.68), (−9.35, −1.27) (south of the road) and (−45.19, 8.93); no signs, plaques or vehicles near. The drive (spline) runs from the gate (−39.8, −11.9) to (−1.4, −0.5); the quarters' road (spline, y −0.04) (38.3, −19.1) → (2.5, −1.2) → (−4.8, 2.2) → (−12.2, 5.1) → (−19.8, 7.5) → (−27.5, 9.7). Kit facts that shape the plan: rooms are one per enterable storey (`<building>-<storey>`), so each contract room is its own building (`transmitter-hall-0`, `generator-room-0`, `control-room-0`, `studio-0`, `office-0`; `negi-home-0`, `pande-home-0`, `shed-0`); **a lone wall piece's doors get no EntityId**, so the wicket is a door of a building; enterable buildings must stand at multiples of 90° but the wings stand at 71°; **kit glass is opaque** (a dim reflective pane), so the studio's window is a frameless opening in both walls with a transparent `glass` prop pane between; the decal kinds can't draw pencil marks small enough to read (board 200 px/m), so the height marks are a modelled prop. **Plan, the relay station** (POI frame = world − (100, 760), pad y 0, every building yaw 0): the compound wall carried round the pad in `masonry` from the wings' ends: south along z −29 (x −32.6…30; its west stretch sunk 0.7 m where the ground dips), east along x 30, north along z 28, and back from (−31, 28) to the north wing's end (−43.53, 2.97) at yaw 116.6. **The wicket**: a 1.3 m frameless cut in `wall-south` (its id and place kept) 1.65–2.95 m from its post end, and behind it, flush with its inside face, the watchman's hut (2 × 2 m, yaw 71, not enterable: a passage) whose outer wall carries the `wicket` door (locked) and whose yard wall an open doorway. **The station block** east of the yard, its front west toward the gate: the **transmitter hall** x 10…22, z 8…16 (5 m storey, `hall` reverb; the transmitters along its north wall, the HT switch on its east wall, the engineer's desk by the corridor door, the feeder trench out through its west wall to the mast's foot); the **generator room** x 12…19, z 16.23…21.23 behind it, its door west to the yard by the mast, an open way into the hall; the **corridor** x 10…25, z 5.77…7.77 with the main door `station` in its west end (notice board, a bench); off its south side the **studio** x 10…13, z 1.54…5.54 (no windows, panelled inside), the **control room** x 13.23…17.23 (the glass in the wall between them, x 13/13.23, z 2.34…4.34), the **office** x 17.46…21.46 and a **record library** x 21.69…24.69 (tape racks). Doors with leaves: wicket, station, the generator room's yard door, the studio's, the office's (the hall, control room, library and hall-to-generator ways stand open: leaves are draws). Keep-clear held: nothing in x −7…7, z 7…21 but the railing (x ±4.5, z 10…18.5, its south side open x −1…1); `ladder-foot` (0, 9.3). Yard: water tank (hide) NW of the mast, the floodlight pole SW of the fence, drums by the generator door, the trench as a concrete strip; outside props avoid the pole and its wires. **Plan, the staff quarters** (frame = world − (40, 690), pad y 0): a stepped row of four single-storey quarters on the road's uphill (north) side, fronts south, each verandah ≥ 5.3 m (z) clear of the road's centreline: `shut` (locked, x −24…−18, front z 15.8, not enterable), **the Negis'** (front room `negi-home` x −16.77…−12.77, z 13.8…17.8; inner room `negi-inner` behind it z 18.03…21.03, the height marks on the doorway between, facing the front room; kitchen `negi-kitchen` x −12.54…−9.54 beside the front room; verandah z 12.2…13.8 on posts), **the Pandes'** (`pande-home` x −8.31…−2.31, z 11.4…16.4) and a fourth (`rana-home` x −1.08…4.92, z 9…14), lime-wash in fading blues and greens under rusted tin; the tin `shed` x −6…−3, z 18.5…21.5 behind; clotheslines behind the Negis', the hand-pump by the road at (−7, 9.5); `entrance` on the road at (−6, 3). Props filed under one material per POI (`wood`, as P16.4: one prop mesh per layer) bar the studio's glass; every light `on: false`.
