---
id: P17-T2-kaal-ghat
task: P17.2
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"          # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-19
---

# Brief: Kaal Ghat, the bargad, the iron bridge, and the Vetala's two poses

## Goal
Build Night 4's places (GDD §2.3, §4 Night 4, §6.2, §8.2, §8.5, §14): **Kaal Ghat** (`poi:kaal-ghat`,
(460, −360), a 34 m pad at −2.7 m on the Syahi Gad's east bank, the ghat road arriving from the
north-north-west), the town's cremation ground, where in August 1986 the cholera dead were burned for
a week without proper rites and rose as the Pishach, with **the bargad**, the great banyan in which a
tantrik bound the **Vetala** three centuries ago; and **the iron bridge** (`poi:iron-bridge`, (380,
−250)), the ghat road's old riveted truss over the river, filling the road's gap there. Also the
**Vetala's body in two still poses** (it is never seen moving: hanging in the bargad, and clinging to
the relay mast, a new place at each lightning flash). Death rites are shown with dignity: the horror
is that they were denied (GDD §14). Two other workers build the haveli and the relay station in
parallel: stay inside your files.

## Read first
- `CLAUDE.md`; this brief's **Worktree setup**; the memory notes below
- `docs/GDD.md` §2.3 (the tantrik and the bargad, the cholera and the pyres), §2.4 (the Vetala's rules), §3 (the Vetala: "an upside-down, bat-still shape among the banyan's aerial roots, too many joints, a radio-static face"), §4 (Night 4 "Kaal Ghat"), §6.2 (the POI table and the as-built paragraphs: match their level of detail), §6.3 (Night 4: the new moon, river mist), §7.6 (the mashaal; temple bells), §8.2 (the Pishach), §8.5 (the Vetala), §13, §14
- `docs/ARCHITECTURE.md` §10.4 (kit, prefabs, placement and streaming, doors, interiors, decals), §15 (AI: the Pishach pack spawns on navigable ground)
- `src/content/pois/mandir.ts` (a stone platform, steps, a tree on a chabutra, bells), `phc-hostel.ts` (a compound; the pack's markers), `src/content/schemas/prefab.schema.ts`, `src/content/buildings/kit.ts`
- `src/content/listeners/phc-hostel.ts`, `src/content/listeners/schema.ts`
- `src/content/world/layout.ts` (the pad; `road:ghat-road` ends at the ghat's centre; the river `river:syahi-gad` and its points; the iron bridge POI has **no pad and `yawDeg: 90`**: read how a turned prefab's frame maps to the world in `src/game/world/poi-footprints.ts`, as the dhaba's prefab is turned 180°)
- `src/game/world/roads.ts` and `roads.test.ts` (**the road leaves a gap over the river at the bridge**, `bridgeGapM`: find where the ribbon stops on each bank and its height there; the terrain is cut by the channel under it), `src/game/world/roadside.ts` (no railing over a gap: yours to build)
- `scripts/blender/props.py`, `scripts/blender/props-phc.py` (a recent props script), `scripts/blender/chudail.py` (**a body made from Quaternius's CC0 base character, fetched by the asset pipeline**: the pattern for the Vetala), `docs/ASSETS.md` §2, §5
- `.claude/briefs/P16-T5-phc-hostel.md` (a finished brief of the same kind)
- First: `pnpm world:preview --region=330,-420,520,-200 --out <scratchpad>/ghat.png`, and look at both sites in the game (`?spawn=kaal-ghat&time=12:00`, `?spawn=iron-bridge&time=12:00`).

## Worktree setup (you run in a git worktree)
- `assets-src/` is gitignored: `ln -s /Users/arunishrajput/Developer/02Projects/Dead-Signal/assets-src assets-src` in the worktree root before any build (don't commit the link).
- `pnpm` needs `--config.verify-deps-before-run=false` here (symlinked `node_modules`).
- Dev server: `pnpm --config.verify-deps-before-run=false dev --port 5182` with a throwaway Vite config (not committed) that adds `/Users/arunishrajput/Developer/02Projects/Dead-Signal/node_modules` to `server.fs.allow`, or KTX2 textures 403.
- E2E: `playwright.config.ts` reuses any server on port 4173 (another tree's build!): run your spec with a throwaway config (copy, `PORT = 4182`, `reuseExistingServer: false`, `--outDir dist-test-4182`), not committed.
- Screenshots: **private headless Playwright scripts** (Chromium new-headless on the GPU; `?renderer=webgpu` and `?renderer=webgl`), not the Playwright MCP browser (shared with the orchestrator and two other workers). Close every browser you start.
- Builds: `pnpm assets:build --only <your ids>`; `git status` must show only your files.
- Memory notes: verify with **`pnpm check`** and read its exit code (`pnpm check > log 2>&1; echo $?`, never piped into `tail`); bare `tsc --noEmit` skips the app config. Commit after every step (`[P17.2/sN]`).

## Files owned (ONLY these may be created or modified)
- `src/content/pois/kaal-ghat.ts`, `src/content/pois/iron-bridge.ts` (stubs already registered in `content/pois/index.ts`: fill them)
- `src/content/listeners/kaal-ghat.ts` (stub already listed in `placements.ts`: fill it)
- `scripts/blender/props-ghat.py` (new: the ghat's and the bridge's props; helpers from `props.py` via `sys.path.insert(0, os.path.dirname(__file__))` and `sys.dont_write_bytecode = True`; never edit `props.py`), `scripts/blender/bargad.py` (new: the banyan), `scripts/blender/vetala.py` (new: the two poses)
- `assets/manifest.json` (**new entries only, inserted directly after the `mdl/chudail-01` entry**, in one block), `assets/fetch.lock.json` (your entries), `public/assets/models/props/<your new files>` (and `models/creatures/` for the Vetala if that's where `mdl/chudail-01` lives), `public/credits.json` and `src/generated/assets.ts` (regenerated by the build)
- `tests/e2e/kaal-ghat.spec.ts` (new, state-only)
- This brief (tick steps, Resume Log, the **As built** section)

Not yours: `docs/**` (write the GDD as-built paragraphs in this brief's **As built** section), `PROGRESS.md`, `layout.ts` and `roads.ts` (report a needed change under Blockers), `placements.ts`, any schema, `content/interaction/**`, `content/items/**`, `content/narrative/**`, `content/radio/**`, `content/documents/**`, `game/**` (the Vetala's runtime and its static face are the orchestrator's), other POIs. If the schema lacks something, work around it and report it under Blockers.

## Interfaces / contracts to honor
POI-local frames per `prefab.schema.ts`; the ghat is unturned (local = world axes), the bridge turned 90°. **Exact ids below: the orchestrator scripts Night 4 against them.**

### Kaal Ghat (`poi:kaal-ghat`)
The cremation ground on the east bank: a broad terrace of flagstones and packed ash at the pad's level, and from its west edge **the ghat**, wide stone steps down to the river's edge (find the river's surface height there and report it). On the terrace: **five pyre platforms** (raised stone platforms about 2 × 2.5 m, each with a heap of charred logs and grey ash, broken clay pots beside some: the pot broken at a cremation), **one still smouldering** (embers that glow: an emissive ember colour in its model and a dim flickering orange light; "the fires here never quite went out"); a **wood shed** (an open tin lean-to on posts, pyre wood stacked under it); the **keeper's hut** (a small stone hut with a creaking door, a cot inside, a lantern, his ledger of the burned on a shelf); a small iron **bell** on a post at the entrance where mourners rang it; rotting marigold garlands, ash, scattered wood. No bodies, no remains: the charred logs and the ash carry it. **The bargad** on the terrace's south-east: a huge old banyan, its trunk a mass of fused stems 4–5 m across, a canopy 25–30 m wide, and **aerial roots hanging from its branches like ropes, like hanging bodies**, many reaching the ground as pillar roots; red kalava threads and cloth strips tied round some. Night 4 is the new moon: it should read in torchlight and the embers' glow only.
- **Spots:** `pyre` (kind `pyre`, at the smouldering pyre: the mashaal is lit there), `bell` (kind `bell`, the entrance bell).
- **Hide spots:** `woodpile` (kind `woodpile`, the shed's stack), `under-charpai` (kind `under-charpai`, the hut's cot).
- **Items:** `{ id: 'mashaal', item: 'item:mashaal' }` lying in the wood shed (an unlit mashaal).
- **Doors:** `hut` (the keeper's hut, `closed`, creaks).
- **Lights:** `embers` (on: orange, dim, flicker high, `interior: false`), `hut-lamp` (lantern, `on: false`).
- **Markers** (ids exact): `entrance` (where the road arrives, facing the ghat), `terrace` (the terrace's middle), `ghat-top` (at the steps' head, facing the river), `ghat-bottom` (on the lowest dry step, facing the river), `bargad` (8–10 m before the tree, facing where it hangs), `vetala-hang` (**where the hanging pose is placed: the point under a big branch at the branch's underside, about 5–6 m up, its yaw facing the `bargad` marker**: the pose's origin is its hooked feet), `pyre-1` … `pyre-5` (before each pyre, facing it; `pyre-1` the smouldering one), `hut` (inside the hut), `pack-1` … `pack-4` (**Pishach spawns** on open navigable ground 15–30 m from the terrace's middle, at the trees' edge on three sides, each with a clear way onto the terrace), `collectible-1` … `collectible-3` (resting spots on flat surfaces, y = the surface: the hut's shelf, a step of the ghat, a pyre platform's edge).
- **Listeners** (`content/listeners/kaal-ghat.ts`, ≤ 12): Ramdeen the pyre keeper by the shed, mourners sitting on the steps and beside the pyres, a man at the bell. `floors` for the steps if they need them.

### The iron bridge (`poi:iron-bridge`)
A riveted iron truss bridge of about 1934 (two trusses, Pratt or Warren, either side of the deck; cross-bracing overhead if it fits the clearance; stone abutments on both banks; iron railings; a timber or concrete deck on iron stringers; rust bleeding down the stone), **filling the road's gap exactly**: the deck meets the road's ends on both banks at their heights (no step over the player's 0.35 m; colliders on the deck and both rails), wide enough for the road (≥ 4.5 m between the trusses). A cast plaque on an end post: a `board` decal **`लोक निर्माण विभाग · कालाघाट`** over **`लोहे का पुल · १९३४`**.
- **Markers:** `west-end`, `east-end` (on the deck at each end, facing along it), `middle` (mid-span, facing the ghat's side), `under` (on the east bank beneath the bridge, if reachable), `collectible-1` (on the railing's top at mid-span, y = the rail's top: a letter tied there).
- No lights, no Listeners.

### The Vetala's two poses (`scripts/blender/vetala.py`)
Two static models (posed and applied, no rig), **`mdl/vetala-hang-01`** and **`mdl/vetala-cling-01`**, from one of Quaternius's CC0 Universal Base Characters (fetched like `mdl/chudail-01`; pick another base than hers), made wrong: about 2.3 m long, emaciated (ribs, spine, a sunken belly), ash-grey-blue skin with a damp sheen (vertex colours), limbs too long with **an extra joint in each forearm and each shin** (a bend where none should be), long fingers and toes curled like a bat's grip, a scrap of grey cloth at the hips, no hair; **its face a smooth featureless oval** as its own mesh with its own material (the runtime paints radio static on it). Two meshes per model, materials named exactly **`vetala-skin`** and **`vetala-face`**.
- `hang`: upside down, hanging by its feet hooked over a branch, **the model's origin at the hooked feet** (the top), the body hanging along −y, arms folded across its chest like a bat's wings, the head at the bottom lifted a little and turned toward its front (+z).
- `cling`: clinging to a vertical lattice face (+z is out from the face it clings to), limbs splayed wide like a spider's, fingers hooked round members, **the head turned about 120° to look back over its shoulder** (along +z), the origin at its chest's contact point on the face.
- ≤ 9k triangles each, group `world-core` (seen at Kaal Ghat and on the mast).

### Props and budgets
- **Props** (`scripts/blender/props-ghat.py`, `bargad.py`): `mdl/bargad-01` (the banyan: ≤ 25k triangles; the trunk, the canopy as clumped leaf cards or blobs that read at night, many hanging and pillar roots; give it a trunk collider box and extra `colliders` boxes for the thick pillar roots in the prefab), `mdl/pyre-01` (a stone platform with charred logs and ash), `mdl/pyre-embers-01` (the smouldering one: the same with glowing embers, emissive), `mdl/clay-pots-broken-01`, `mdl/ghat-bell-01` (a small iron bell on a post, or reuse `mdl/temple-bell-01` on a post if it reads), `mdl/truss-bridge-01` (the bridge's iron: trusses, stringers, rails; the deck as kit slabs or part of the model), `mdl/mashaal-stand-01` only if it earns its draw. Reuse `woodpile-01`, `charpai`, `lantern-hurricane-01`, `garland-01`, `sacks-01` first.
- **Budgets** (PRD §6.1; ASSETS §5): props ≤ 3k triangles each except the bargad (≤ 25k), the bridge (≤ 12k) and the poses (≤ 9k); group `world-core` unless heavy and single-POI (then `poi-kaal-ghat`). Measure draw calls (`__DS__.perf()`, scene-pass draws with shadow maps, median of a few frames; `?time=22:00&weather=storm`, torch on, lightning held) at the `entrance` looking across the terrace to the bargad, at `ghat-top`, at `bargad`, and on the bridge's `middle` looking toward the ghat, on WebGL Low (≤ 120), Medium (≤ 200), High (≤ 300) and WebGPU High (≤ 400).

## Steps
- [x] s1. Site study: the world preview and day screenshots at both sites; the river's surface by the ghat; the road's gap at the bridge (where the ribbon ends on each bank, its height, the gap's length); the plan in the Resume Log (the terrace, the steps, the pyres, the shed, the hut, the bargad's place; the bridge's span, abutments and deck heights).
- [ ] s2. The Vetala: `scripts/blender/vetala.py`, its manifest entries (after `mdl/chudail-01`), fetched and built; Blender renders of both poses checked (the extra joints, the featureless face, the hang's origin at the feet).
- [ ] s3. The bargad (`scripts/blender/bargad.py`) and the props (`props-ghat.py`); manifest entries; `pnpm assets:validate`; `pnpm assets:build --only …`.
- [ ] s4. `content/pois/kaal-ghat.ts`: the terrace, the ghat, the pyres, the shed, the hut, the bell, the bargad and its colliders; spots, hide spots, the mashaal, lights, markers.
- [ ] s5. `content/pois/iron-bridge.ts`: the bridge in the gap; walk it end to end (no step, no fall-through; the rails hold).
- [ ] s6. The Listeners (`content/listeners/kaal-ghat.ts`); check them during a broadcast (`__DS__.broadcast.start(4)` at the ghat): they wake and move unseen, not stuck.
- [ ] s7. The pack's ground: with the navmesh wanted (`__DS__.nav.want(true)`), `nav.path` from each of `pack-1..4` to `terrace` is whole (report lengths); live, `__DS__.spawn('pishach', …)` at the markers (see how `tests/e2e/pishach.spec.ts` spawns a pack) closes on a player at `terrace`.
- [ ] s8. `tests/e2e/kaal-ghat.spec.ts` (state-only, `test.slow`, both renderers): at `?spawn=kaal-ghat` it's built and near; the hut is a room; at `?spawn=iron-bridge` the bridge is built and a player put on `west-end` walks (held input) to `east-end` without falling below the deck; every contract marker and spot exists; the mashaal is a pickup; no console errors.
- [ ] s9. Runtime check (private headless scripts, both renderers): screenshots at 12:00, 19:00, 22:00 (and 22:00 in rain and in a fog bank): the ghat from the road, the pyres (the embers' glow at night), the bargad and its roots by torchlight (from `bargad`), the hut, the bridge from the bank and from its deck; the Vetala's poses placed by a debug script at `vetala-hang` (not committed: a private script that adds the model to the scene) to check its scale and place in the roots; the draw calls; iterate on the look (GDD §13–14). Write the **As built** paragraphs (Kaal Ghat and the bargad, the iron bridge, the Vetala). `pnpm check` green.

## Acceptance criteria
- [ ] Both places stand where they should and read as GDD §4 Night 4, §6.2, §13–14 by day, dusk and night on both renderers; `?spawn=kaal-ghat` and `?spawn=iron-bridge` work; no console errors.
- [ ] The bridge fills the road's gap: walkable end to end on both renderers, no fall-through.
- [ ] Every contract id exists exactly (spots, hide spots, items, doors, lights, markers); the pack's paths are whole; the Vetala's models have the named materials and origins.
- [ ] The Listeners wake during a broadcast without sticking.
- [ ] Draw calls within PRD §6.1 on every tier measured (numbers in the Resume Log); triangles within budget.
- [ ] `pnpm check` exit 0; `pnpm assets:validate` passes; `tests/e2e/kaal-ghat.spec.ts` passes on both projects (throwaway config).

## Verification commands
```bash
pnpm --config.verify-deps-before-run=false check > /tmp/check-t2.log 2>&1; echo "exit $?"
pnpm --config.verify-deps-before-run=false assets:validate
pnpm --config.verify-deps-before-run=false exec playwright test -c playwright.worktree.config.ts tests/e2e/kaal-ghat.spec.ts
```

## Out of scope
- What the spots do (the pyre lighting the mashaal, the bell's stun is already built), the Vetala's runtime (showing, hiding, moving it, its static face), the reveal, the pack's script, the documents, tales, triggers, stations (the orchestrator's).
- Other POIs, the layout, roads, schemas, items, dependency changes, CI, docs, `PROGRESS.md`.

## Blockers
- (not blocking; noted for the orchestrator) **The ghat road's power line crosses the gorge along the bridge**: its wires run 2.8 m north of the bridge's axis, 4.6–5.5 m over the deck (`roadside.ts` puts a pole at each bank and spans them), so a through truss with overhead bracing would be threaded by them. The bridge is built as a riveted pony truss. If a through truss is wanted, the line must skip the bridge (a `roadside` / `ROADSIDE_TUNING` change: not mine).
- (not blocking) **There is no water in the river**: the Syahi Gad is the channel's dry bed (mist lies on it). The ghat's steps end on an apron on the bed; if a water surface is added later, the lowest steps will simply stand in it.

## As built
_(the worker writes the GDD §6.2 paragraphs here: Kaal Ghat and the bargad, the iron bridge; and a short one on the Vetala's poses)_

## Resume Log
- 2026-11-19T02:30 created by orchestrator
- 2026-11-19T11:40 s1 done: site study. **Ghat:** pad −2.694 (natural), flat (±0.00) from the road's end out to the bank; the bank edge runs NNW–SSE (local x −32.3 at z 20, −25.8 at z 0, −22.8 at z −10, −20.8 at z −20, −19 at z −30, −18.5 at z −40), and the channel's wall drops 10.2–10.7 m over 7.5–8.5 m (≈ 54°) to the flat bed. **No water surface exists in the world:** the Syahi Gad is the channel's dry mud bed (the river mist lies on it, the ambience plays by distance); the "river's surface" by the ghat is that bed: world −12.88 at local z 0, −13.2 at z −25, −13.3 at z −35 (pad-relative −10.18 … −10.68). The ground rises 0.5–1.5 m past local z −35 (the pad's blend), and the forest stands from ~35 m out; the ghat road comes in from local (−8.5, 32.8) to the centre on the pad's level; the `STRONG CURRENT` sign stands at world (454.2, −319.9) (local (−5.8, 40.1)) and the line's last pole at (459.8, −339.1) (local (−0.2, 20.9)), just east of the road: both kept clear. **Bridge gap** (`roads.ts` keep flags + the ribbons): the west ribbon ends at road point 188, world (363.43, −241.83), road y −2.55 (ribbon crown −2.46, edges −2.52), tangent yaw 112.3°; the east one starts at point 209, (399.02, −262.00), y −2.54, yaw 124.0°; the gap is 41.0 m along the curve, a 40.91 m chord at world yaw 119.54° (POI-local 29.54°, the POI turned 90°: world = (380 + lz, −250 − lx)); the chord's middle is world (381.23, −251.92) = local (1.92, 1.23). The banks break ~1.8 m in from the west end and ~4.5 m in from the east end; the bed is flat at −11.1 … −11.45 across 18 m; the POI's origin y is the bed under (380, −250): −11.254. **The power line** on the road's north verge (poles at (354.33, −232.76) and (421.05, −272.11)) spans the gorge 2.8 m north of the bridge's axis, 4.6–5.5 m above deck level: a through truss would be threaded by its wires, so the bridge is a **pony truss** (noted under Blockers). Day shots (WebGL 12:00): a deep, straight-walled rock gorge with a mud floor, the pad a bare clearing ringed by pine. **Plan, Kaal Ghat** (POI-local, unturned, y over the pad): the **ghat** on the terrace's south-west, where the bank runs nearly N–S (axis-aligned, so Listener floors fit): steps 10 m wide (z −34 … −24) from a head platform (x −20.5 … −17.5, flags at 0.05) down two flights of 17 risers (0.309 m, treads 0.33 m) with a 1.8 m landing at −5.2, to an apron on the bed (−10.45; x −35 … −33.5), between two coursed-stone **bastions** 2.5 m wide (x −35 … −17.5, z −36.5 … −34 and −24 … −21.5) rising from the bed to the terrace's level, low parapets on their river ends (the steps stand above the rock everywhere; the bastions close the voids under the flights); **pyres** in an arc along the bank north of the ghat's head (pyre-1, the smouldering one, nearest it at (−13, −18), then (−14.5, −11.5), (−16, −5), (−17.5, 1.5), (−19, 8)), flagstones round them and the ghat's head; the **wood shed** (tin lean-to, x 7 … 12, z 6 … 9, open to the west) and the **keeper's hut** (4 × 3 m stone, x 8 … 12, z 12 … 15, door to the west) in the north-east, off the road's east side; the **bell** on a post at the road's west verge where it enters (−11.6, 26.5); the **bargad** in the south-east (trunk at (17, −17), canopy ~28 m), its big branch reaching north-west toward the terrace with the hanging point ~5 m out and 5.5 m up; `terrace` ≈ (−4, −4), the pack on the pad's open ground 15–30 m from it to the north, east and south (checked against the trees in s4). **Plan, the iron bridge** (bridge frame: origin the deck's top at mid-chord, +z along the chord east): a riveted Pratt **pony truss** of 35 m (10 panels × 3.5 m, bearings at ±17.5 m), its trusses at ±3.0 m (5.6 m clear between the rails), top chords 2.6 m over the deck, inclined end posts, knee braces from the floor beams, an iron handrail inside each truss; a timber deck on iron stringers and floor beams, its top at world −2.44 (2 cm over the ribbons' crown, no step), running 1 m onto the ribbon at each end; coursed-stone **abutments** at each bank from the bed (−11.3) to the deck with wing walls, rust streaks from the bearings; colliders: the deck, both truss lines (1.6 m), the abutments. verified: `pnpm world:preview --region=330,-420,520,-200` → PNG (ghat pad −2.7 natural; bridge no pad, final −11.3); private probes (terrain, road keep flags, ribbon vertices, roadside plan) via Vite's runner; private headless shots (WebGL 12:00, 9 views) → no console errors.
