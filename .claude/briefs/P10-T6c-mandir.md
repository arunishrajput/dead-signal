---
id: P10-T6c-mandir
task: P10.6
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: the Bhairav Mandir in its deodar grove (sanctuary, bells, oil lamps)

## Goal
The player's sanctuary (GDD §6.1 "safe-ish places", §6.2, §7.6 temple bells, §13, **§14 cultural care**): a small **Kumaoni stone temple** (`poi:mandir`, (−160, −260), a 28 m pad inside the sacred deodar grove) reached by `road:mandir-lane`: a raised flagstone platform with a few steps, a square **stone shrine** (dry-stone/masonry walls, a carved wooden doorway, a stepped **pyramidal slate roof** with a small finial), a **sindoor-red stone** inside (an aniconic, sindoor-smeared stone: no deity image or likeness), **brass bells** hung across the entrance on a wooden beam (the first ringable bells; P11 makes them interactive, P14 gives them their stun), **oil lamps** (diyas in a niche and on the platform, lit: P10.5's `oil-lamp` kind), a **peepal tree** beside it (see below), a low boundary wall, a tin donation box, marigold garlands (simple geometry), a few brass vessels. Calm, cared-for, old. It must never look desecrated or mocked: it's where the player is safe.

## Read first
- `CLAUDE.md`
- `.claude/briefs/P10-T6a-dhaba.md`, `src/content/pois/dhaba.ts` (patterns), `docs/ARCHITECTURE.md` §10.2 (Trees: the procedural species), §10.4 (Kit, Prefabs, Placement, Doors, Interiors, Decals), `docs/GDD.md` §6, §7.6, §13, §14
- `src/engine/procgen/tree.ts`, `src/content/tuning/trees.ts`, `src/content/world/scatter.ts` (the grove: keep the deodars, clear the platform: the pad and POI clearance already do)
- `scripts/blender/props.py` (P10.7's prop generator, for the bells, the diya, the donation box, vessels)
- Run `pnpm world:preview --region -230,-330,-90,-190 --out <scratchpad>/mandir.png` first.

## Files owned (ONLY these may be created or modified)
- `src/content/pois/mandir.ts` (new), `src/content/pois/index.ts` (register it)
- `scripts/blender/props.py`, `assets/manifest.json`, `assets/fetch.lock.json`, `public/assets/models/props/**`, `public/credits.json`, `src/generated/assets.ts`, `docs/ASSETS.md` (new props: `mdl/temple-bell-01` (hanging brass bell with its clapper), `mdl/diya-01`, `mdl/donation-box-01`, `mdl/brass-vessels-01`, `mdl/sindoor-stone-01`; P10.7's conventions; a `flame` material on the diya)
- The peepal: either a static model built by the same Blender script (`mdl/peepal-01`, a broad heart-leaved crown is enough at night; ≤ 8k triangles per ASSETS §5) or a new species in `engine/procgen/tree.ts` if that's cheaper and you own `src/engine/procgen/tree.ts`, `src/content/tuning/trees.ts` for it: choose the Blender model unless the procedural one is clearly simpler; report the choice
- `tests/e2e/mandir.spec.ts` (new, state-only)
- `docs/GDD.md` §6.2 (an "As built (P10.6)" line for the mandir)

## Interfaces / contracts to honor
- The shrine is a room (enterable, small: the reverb space `stepwell`'s bright stone or `room`; choose and say why), lit by diyas; the platform is under the open sky.
- Markers: `mandir`, `bells` (in front of the bells, facing them), `shrine`; an interactable placeholder per bell (`kind: 'bell'`, ids `bell-1`…) for P11.
- Respect §14: no deity likeness, nothing broken, burnt or defaced, no gore; the horror never enters here.
- Budgets: draw calls at 22:00 on WebGL Medium (≤ 200) and WebGPU High in the grove (the grove is dense: report the numbers; trees dominate).

## Steps
- [x] s1. Site study (preview + a screenshot); plan in the Resume Log.
- [x] s2. Props (bells, diya, donation box, vessels, sindoor stone, peepal): generator kinds, manifest, build, credits.
- [x] s3. `content/pois/mandir.ts`: platform, steps, shrine, roof, bell beam, wall, props, lights, markers, interactables.
- [x] s4. `tests/e2e/mandir.spec.ts` (state-only, `test.slow`, both renderers): `?spawn=mandir` builds it, the shrine is a room, the bell interactables exist, no console errors.
- [ ] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): screenshots at 12:00, 19:00 and 22:00 (the diyas glowing in the dark grove), both renderers; draw calls. Iterate on the look. Docs; `pnpm check` green.

## Acceptance criteria
- [ ] The mandir reads as a cared-for Kumaoni shrine in its grove at day, dusk and night on both renderers; §14 respected; no console errors; `?spawn=mandir` works.
- [ ] Budgets within PRD §6.1; `pnpm check` and the mandir spec pass.

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/mandir.spec.ts
```

## Out of scope
- Ringing the bells, their stun, sanctuary rules (P11/P14); temple-bell audio beyond what exists.
- Moving roads or pads; dependency changes; `PROGRESS.md`.

## Blockers
_(none)_

## Resume Log
- 2026-10-31T11:55 created by orchestrator
- 2026-10-31T21:40 s1 site + plan. Site (`world:preview`, MCP screenshot from the lane `.playwright-mcp/md1-site-lane.png`): the pad is flat at −7.86 m (r 28); the grove's deodars stand from 33 m out (clearance pad + 5 m); `road:mandir-lane` comes in from the east along z ≈ 0 and ends at the centre (the `?spawn=mandir` point, facing the bazaar: NNE). POI not turned: local = world − (−160, −260). **Plan:** the shrine faces east down the lane (gate 3 m west of the lane's end, door 13 m, on its axis): a compound of low coursed-stone walls (x −24…−3, z −11…11, 0.75 m; a 3.2 m gate on the lane with two 1.15 m posts carrying diyas); a flagstone platform (jagati) 11 × 10 m, 0.6 m up (kit slab, `slate` top, faced with stone walls), four steps up its east side; the cella a 4 × 4 m `building` (walls 0.4 m, `slate` faces both sides = coursed stone, no plinth, storey 2.8 m, an open doorway 1 × 2 m without a leaf, small side windows), reverb `stepwell` (its flutter's 21 ms is the cella's 3.6 m wall to wall; bright stone, bells ring long), roof `rcc` flat (no parapet) under a stepped **phamsana** roof of free kit slabs (slate tops) over recessed necks, a stone amalaka + brass kalash finial; the bell beam (two wooden posts + a wooden beam, kit) across the way in 2.4 m up, four brass bells (P11 `bell-1…4`); inside the sindoor stone on a pedestal against the back wall, a diya, puja vessels; a red tin donation box by the door; a peepal on a 3 × 3 m stone chabutra NE of the platform (Blender model: a procedural species would need the tree renderer to place a single tree at a POI, not this brief's files); boards `श्री भैरव मंदिर`, `दान पात्र`, `जूते यहाँ उतारें`. Markers `mandir` (forecourt), `bells`, `shrine`.
- 2026-10-31T22:10 s2 done: `props.py` mandir kinds (a fixed integer `Hash` for the peepal's leaves; `bead`, `warp_xy`, `leaf_card` helpers; new vertex-coloured surface `leaf`): `mdl/temple-bell-01` 1,352 tris (hangs from its origin), `diya-01` 326 (`flame`), `donation-box-01` 200, `brass-vessels-01` 1,524, `sindoor-stone-01` 1,176 (a rough stone and two small ones, no likeness), `garland-01` 1,236 (hangs from its origin), and two not in the brief's list but needed for the look: `temple-doorway-01` 920 (the "carved wooden doorway": lotus and floral work, no figures) and `temple-finial-01` 1,480 (amalaka + kalash). **Peepal: Blender model** (`mdl/peepal-01`, 7,776 tris) — a procedural species would also need the tree renderer to place one tree at a POI. It must be `category: trees` (the props budget is 3k, trees 8k), so it ships at `public/assets/models/trees/peepal-01.glb` (outside the brief's literal `models/props/**`; the only place the pipeline puts a tree). Iterated in the world on sight (egg-like stone → rough cluster; pale ghost-white peepal → grey bark, denser shell-sampled crown; bolder doorway bands) and cut to 7 material names for the draw budget (see s3). All 30 `props.py` models refetched: the 21 older ones regenerate byte-identically (only their lock keys change). ASSETS.md updated. verified: `pnpm assets:validate` → 117 entries valid; `pnpm typecheck` → clean; `pnpm vitest run scripts/assets src/game/world/poi-props` → 67 passed
- 2026-10-31T22:20 s3 done: `content/pois/mandir.ts` per the s1 plan (registered in `pois/index.ts`), revised on sight: the phamsana roof 7 slate-topped tiers over recessed necks (2.36 m; 6 tiers of 0.14 m read as a mound), wooden fascia boards round the first tier (Kumaoni eaves; hide the RCC slab's grey edge), a little slate gable over the bell beam (a bare post-and-beam read as a gallows), the posts kit walls of wood (a pillar's brick footing and concrete cap were two more batches), **the two lamp niches beside the door dropped**: from the lane at night the pair of lit squares at eye height read as glowing red eyes on the shrine (GDD §14) — the door's diyas stand on the platform instead. Built: 47 pieces, 786 kit + ~25.7k prop triangles, 61 colliders, 1 room (`shrine-0`, reverb `stepwell`, 3 portals: the door, two side windows), 2 shelters, no doors (the doorway has no leaf). Props: doorway (own box: the threshold), garland ×2, finial, stone, 11 diyas, vessels, 5 bells (`bell-1…4` on the beam, `bell-5` in the cella), donation box, peepal (no collider; a trunk box in `colliders`); interactables `bell-1…5` (`kind: 'bell'`); markers `mandir` (forecourt, facing the shrine), `bells` (1 m before the beam, facing it), `shrine` (in the cella, facing the stone); boards `श्री भैरव मंदिर / कालाघाट`, `दान पात्र`, `जूते यहाँ उतारें`. **Lights: 4** (shrine, door, two gateposts), so Medium's 4 pool slots keep all lit without swapping (with 6, the cella's lamp lost its slot from the bells); the shrine's and door's 2 m over their diyas (a pool is a downward cone: at the flame it lit only the floor), intensity 6. **Draw calls:** at first 70–84 for the mandir (26 meshes; WebGL Medium 22:00: bells 218, inside 231 > 200) → 7 prop material names, 4 kit slots (slate, wood, concrete, paint), the cella floor in the shell batch, the cella's furnishings drawn with the shell (the leafless doorway shows the cella from the whole forecourt anyway; their 5 materials merge into the shell's batches): 12 meshes, ~40 draws. verified: `pnpm typecheck` → clean; `pnpm vitest run src/game/buildings src/game/world src/content` → 37 files, 348 passed
- 2026-10-31T22:30 s4 done: `tests/e2e/mandir.spec.ts` (state-only, `test.slow`, both renderers; `?spawn=mandir` at 22:00 in rain): built and near at play, no props missing; decals ready, 3 shell + 0 interior in 1 mesh; 1 ambient volume, 4 lamps all lit, no mandir doors; `buildings.poi` rooms = [`room:shrine-0`], markers mandir/bells/shrine; the bells: the game doesn't list interactables at runtime until P11, so the spec imports `MANDIR_PREFAB` and checks `bell-1…5` (`kind: 'bell'`) and that from the `bells` marker's eye each beam bell is within `DOOR_TUNING.reachM` and ahead (against the built POI's origin); in the cella `room:shrine-0`, space and reverb `stepwell`, interior bed > 0.9, rain sheltered; at `bells` out of the room, unsheltered; no console errors. (`interiors.rooms` counts every built POI's rooms, the bazaar's too at the shell tier, so the spec doesn't assert it.) verified: `pnpm exec playwright test tests/e2e/mandir.spec.ts` → 2 passed (webgl 29 s, webgpu 14 s); `CI=1 … --project=webgl` → 1 passed (53 s)
