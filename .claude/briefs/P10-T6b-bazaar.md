---
id: P10-T6b-bazaar
task: P10.6
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: the bazaar main street and the chowk (8 facades, 2 enterable shops)

## Goal
Kalaghat's first town space (GDD §4 Night 1, §6.2, §13): the **bazaar main street** off the **chowk** at the valley's origin (`poi:bazaar`, (0, 0), a 70 m pad at height 0): a row of **eight** narrow one- and two-storey shop-houses in peeling pastel lime-wash and bare brick under slate and rusted tin, rolling steel shutters pulled down or half up, wooden balconies and chhajjas, hand-painted Devanagari/English shop boards (fictional names: a cloth merchant, a kirana, a sweet shop, a chemist, a tailor, a hardware store…), a few faded film posters; **two enterable shops**: the **radio repair shop** (benches of opened transistor radios, a soldering iron, valves, a shelf of sets: P10.7's radio, shelf, table, stool; a bare bulb) and the **tea stall** (a counter, kettle, glass tray, pressure stove, benches, a tin awning; later "full of Listeners", P14); the **chowk**: an open square with the **transformer** on its poles (Night 1's fuse puzzle site: a box on a two-pole H-frame with a fuse box at chest height, built from kit pillars/slabs/metal pieces or a new Blender prop if needed), a hand-pump, sacks, a bicycle against a wall, a sign or two. Dusk to night it should feel abandoned in a hurry in 1986.

## Read first
- `CLAUDE.md`
- `.claude/briefs/P10-T6a-dhaba.md` and `src/content/pois/dhaba.ts` (the dhaba: follow its patterns, decals included), `docs/ARCHITECTURE.md` §10.4 (Kit, Prefabs, Placement, Doors, Interiors, Decals), `docs/GDD.md` §4, §6.2, §13, §14
- `src/content/world/layout.ts`: the bazaar's pad and the other POIs on or beside it (`poi:post-exchange` (70, 40), `poi:talkies` (−60, 30), `poi:bus-stand` (40, −60): leave their pads clear for their own prefabs later), the roads that start or end here (`road:ridge-service` from the bazaar, `road:highway` ending at the bus stand, `road:phc-lane` from the talkies, `road:haveli-drive` from the post office, `road:ghat-road` from the bus stand, `road:mandir-lane`): the street must line a real road or lane, and nothing may stand on a carriageway
- Run `pnpm world:preview --region -110,-110,110,110 --out <scratchpad>/bazaar.png` first.

## Files owned (ONLY these may be created or modified)
- `src/content/pois/bazaar.ts` (new), `src/content/pois/index.ts` (register it)
- `scripts/blender/props.py`, `assets/manifest.json`, `assets/fetch.lock.json`, `public/assets/models/props/**`, `public/credits.json`, `src/generated/assets.ts`, `docs/ASSETS.md` (only if a new prop is truly needed: the transformer, a soldering iron/valve clutter; follow P10.7's conventions, ≤ 3k triangles, group `world-core`)
- `tests/e2e/bazaar.spec.ts` (new, state-only)
- `docs/GDD.md` §6.2 (an "As built (P10.6)" line for the bazaar)

## Interfaces / contracts to honor
- POI-local frame, enterable buildings at world yaws multiple of 90° (if the street isn't axis-aligned, set the bazaar POI's `yawDeg` in the layout only with the orchestrator's OK: report it under Blockers instead; non-enterable facades may sit at any yaw).
- Shops' interiors are rooms (`enterable`), shopfronts with half-up rolling shutters you can duck under or a door; the other six facades are shells (shutters down, upper windows shuttered).
- Markers: `chowk`, `tea-stall`, `radio-shop`, `transformer`; a hide spot in each shop; lights: the radio shop's bulb, the tea stall's lantern, maybe one dead tube light.
- Budgets: report draw calls in the street at 22:00 on WebGL Medium (≤ 200) and WebGPU High (≤ 400), standing in the chowk looking down the street, and triangles; the eight facades are one batched shell (P10.2).

## Steps
- [x] s1. Site study (preview + a screenshot at the chowk); sketch the plan in the Resume Log.
- [x] s2. `content/pois/bazaar.ts`: facades, the two shops, the chowk, the transformer (pieces or a prop), props, lights, decals, markers, hide spots.
- [x] s3. `tests/e2e/bazaar.spec.ts` (state-only, `test.slow`, both renderers): `?spawn=bazaar` builds it, both shops are rooms, the listener inside the tea stall hears the room's reverb, no console errors.
- [x] s4. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): screenshots at 12:00, 19:00 and 22:00, and at 22:00 in rain from inside the tea stall, both renderers; draw calls as above. Iterate on the look. Docs; `pnpm check` green.

## Acceptance criteria
- [x] The street, the two shops and the chowk read as GDD §6.2/§13 at day, dusk and night on both renderers; no console errors; `?spawn=bazaar` works.
- [x] Budgets within PRD §6.1; `pnpm check` and the bazaar spec pass.

## Verification commands
```bash
pnpm check
pnpm exec playwright test tests/e2e/bazaar.spec.ts
```

## Out of scope
- The talkies, post office, bus stand (their own POIs later); the fuse puzzle's logic (P11/P16); Listeners (P14).
- Moving roads or pads; dependency changes; `PROGRESS.md`.

## Blockers
- (not blocking this brief) `tests/e2e/interiors.spec.ts` ends by standing 400 m east of the PHC stand-in's `front` marker, at (−20, 148.5), and expects no lamps (no POI near). That spot is 114.6 m from the bazaar's shell bounds (the street ends at z 34.2): it stays `shell` only because near needs < 112 m (120 − hysteresis 8). It passes (both renderers), but any growth of the bazaar northward (P16.2) will put its 4 lamps in the pool there. Suggested fix (orchestrator, not my file): stand 400 m along −x or +z from the PHC instead, or assert the PHC's own lamps are gone.
- (follow-up, lighting; not this brief's files) At night the radio shop's bulb leaks a thin orange line onto the outside of its street wall: along the plinth's top ledge (0.45 m) and the ground seam at the wall's foot (shadow bias on thin up-facing ledges next to a lit room). Moving the bulb 2 m from that wall dimmed it; it doesn't show from the chowk at normal distances. The dhaba's walls would do the same.
- (docs, orchestrator) ARCHITECTURE §10.4 isn't in my files: `POI_PREFABS` now holds the bazaar too, and the decal atlas with the dhaba's and the bazaar's 27 decals is 2048 px (the paragraph says the dhaba's 8 fill 1024).

## Resume Log
- 2026-10-31T11:50 created by orchestrator
- 2026-10-31T17:30 s1 site + plan. Site: the pad is flat at 0 (r 70); **no road crosses it**: `road:ridge-service` starts inside its north edge at (10, 60) heading NNE, the highway ends at the bus stand (40, −60), the phc lane and haveli drive start at the talkies and the post office. The perf route (`perf-route.spec.ts`) flies straight (40, −60) → (0, 0) → (10, 60), so the street is the continuation of the service road into the chowk along that line and must keep it clear. `?spawn=bazaar` stands at (0, 0) facing −z (`levels.ts`: atan2(0, 0)), so the chowk's south side is what the player sees first. POI not turned (local = world: +x east, +z north; note facing +z, +x is on the left). **Plan:** the chowk an open square round (0, 0); its north side the two enterable shops at the street's mouth, fronts to the chowk (yaw 180, z = 11): Mohan's tea stall (6 × 5, x −6.4…−0.4, tin lean-to, half-up shutter + side door on the street, a tin awning on three posts over a concrete apron, benches) and Bisht Radio Service (5 × 6, x 9.6…14.6, two storeys, slate, half-up shutter + a door, bulb, workbench, shelf of sets, almirah hide spot); the street north between two rows (x ≈ −0.4 west fronts facing +x, x ≈ 9.5 east fronts facing −x; ~10 m between fronts, stone-flag paving 7.1 m wide, otla platforms), z 11…34: west cloth (2 st, wooden balcony, slate), kirana (Pant Kirana: the dhaba's 1986 calendar; tin gable), chemist (2 st, RCC); east sweets (2 st, metal balcony, tin gable), tailor (tin lean-to), an alley, hardware (2 st, upper bare brick, RCC). Chowk south: the transformer on a double-pole frame at (−5, −9) turned 29° so the LT fuse box faces the spawn (new prop), a hand-pump, a shut paan kiosk at (10.5, −8.5), the town board on posts at x −11. Boards on every front, 1986 posters on the radio shop's street wall, a Jan Vani tin advert upstairs, calendars stopped at August 1986. Lights: radio bulb, tea lantern, two dead tubes.
- 2026-10-31T17:45 s2 done: `content/pois/bazaar.ts` per the s1 plan (registered in `pois/index.ts`): 9 buildings (8 shop-houses + a tin paan kiosk on the chowk), 2 rooms (tea stall, radio shop: `room` reverb), doors: tea stall side (open), radio shop (closed, creak 0.6), chemist front (locked); stone-flag street slab (slate top: brick and concrete tops grew a moss carpet), tea-stall apron + awning on posts, otlas; 48 props, 4 lamps (radio bulb, tea lantern, dead tubes in the stall and over the radio shutter), 19 decals (8 shop boards, kiosk board, Jan Vani advert, town board, danger plate, 3 posters, tea menu, "आज नकद कल उधार", 2 calendars at 1986-08), markers `chowk`, `street`, `tea-stall`, `radio-shop`, `transformer` (before the fuse box, facing it), hide spots under the tea stall's charpai and the radio shop's almirah, interactables `fuse-box`, `workbench` (radio), `kettle`; transformer colliders as prefab boxes. New props from `props.py`: `mdl/transformer-01` (2,666 tris), `mdl/radio-parts-01` (1,538), `mdl/radio-valve-01` (252); the other 18 props regenerate byte-identically (only their lock keys changed). Built in Node: 109 pieces, 7,834 kit triangles, 306 colliders, 15 shelters; perf-route line clears every collider above step height by ≥ 1.89 m (the tea awning's east post). verified: `pnpm check` → 126 files, 1051 tests passed
- 2026-10-31T18:05 s3 done: `tests/e2e/bazaar.spec.ts` (state-only, `test.slow`, both renderers; `?spawn=bazaar` at 22:00 in rain): built and near at play, no props missing; decals ready, 15 shell + 4 interior in 2 meshes; 2 rooms, 2 volumes, 4 lamps (2 lit); doors tea-stall open, radio-shop closed, chemist locked; markers chowk/street/tea-stall/radio-shop/transformer; in the tea stall `room:tea-stall-0`, space and reverb `room`, interior bed > 0.9, rain sheltered; the radio shop `room:radio-shop-0`; no console errors. Street slab shortened to end at z 34.2 (with the shops) for margin in interiors.spec (see Blockers). verified: `pnpm exec playwright test tests/e2e/bazaar.spec.ts` → 2 passed (webgl 1.1 m, webgpu 18 s); `CI=1 … --project=webgl` → 1 passed (48 s); interiors + buildings specs → 4 passed
- 2026-10-31T19:10 s4 done (resumed after the usage limit; tree clean at fc171e3). Playwright MCP (dev, port 5180), both renderers: 12:00, 19:00, 22:00 clear (chowk looking up the street, the spawn's view south, the street from its north end) and 22:00 rain (inside the tea stall looking out through the hatch, the radio shop, the chowk): `.playwright-mcp/bz4-gl-*`, `bz5-gpu-*`; console 0 errors. Iterated: street paving brick → stone flags (moss carpet), started at the shop fronts' line, 4 cm proud; peel varied 0.25–0.55; tea apron under the awning; kirana's back door dropped (a draw, unseen); the radio bulb moved 2 m off the street wall (see Blockers: a light line at the wall's foot). Draw calls (median, scene pass, 22:00, 1280×800), WebGL Medium: chowk looking up the street 166 (bazaar hidden 92), mid-street 150, inside the tea stall 196, inside the radio shop 179; same in rain. WebGPU High: 247 (hidden 139), 225, 288, 277; same in rain. Triangles in view 0.62 M (Medium) / 0.99 M (High); the bazaar's kit 7,962 tris, 33.6k with props. Docs: GDD §6.2 "As built (P10.6): the bazaar and the chowk"; ASSETS.md props (s2). verified: `pnpm check` → 126 files, 1051 tests passed; `pnpm exec playwright test tests/e2e/bazaar.spec.ts` → 2 passed (webgl 41 s, webgpu 12 s)
