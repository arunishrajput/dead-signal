---
id: P10-T5-interiors
task: P10.5
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: interiors: ambient override, no leaks, roofs keep the rain off, room reverb, lights, culling

## Goal
Stepping into a built POI's room (`PoiBuild.rooms`, P10.2) must feel like being **indoors**: the sky's fill and environment fade out (ambient volumes, P6.4), no moon/sun or rain leaks in, the reverb becomes the room's (P9.6), the ambience goes `interior` (P9.4, automatic from the ambient volumes), interior lamps (`PoiBuild.lights`: bulbs, tube lights, lanterns, oil lamps) light it through the shared local light pool (P6.6) with their bulbs/flames glowing, and the rest of the time the **interior meshes and interior props aren't drawn** unless the camera is inside or looking in through a nearby door or window (portal-lite room visibility). Roofs (kit roofs and free roof pieces, verandahs included) become **shelters** (P7.4: no rain, motes inside, eave drips).

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §9.3 (ambient volumes, light manager, flicker profiles, shadow budget), §9.4 (shelters: rain, motes, drips; fog), §9.2 (AO: `POST_TUNING.ao`, "subtle outdoors at night, retune for interiors"), §10.4 (Kit, Prefabs, Placement and streaming, Doors), §16 (ambience zones, reverb zones and how volumes choose a space)
- `src/game/atmosphere/ambient-volumes.ts`, `src/game/atmosphere/WorldAtmosphere.tsx` (how the camera's ambient scale dims the fill and environment), `src/engine/render/shelters.ts`, `src/engine/render/light-manager.ts`, `src/engine/render/flicker.ts`, `src/content/tuning/lights.ts`, `src/game/world/WorldStreetlights.tsx` (a lamp user: bulbs' glow from `LocalLight.level`)
- `src/game/audio/reverb-zones.ts`, `src/content/audio/reverb.ts` (the dhaba's placeholder volume stays until P10.6 builds the dhaba), `src/game/audio/ambience-zones.ts`
- `src/game/world/WorldBuildings.tsx`, `poi-props.ts` (the `flame`/`dial` materials), `buildings-streamer.ts`, `src/game/level/LevelScene.tsx` (`ambientVolumes`, `shelters`, `lights` live here)
- `src/content/tuning/post.ts` (AO)

## Files owned (ONLY these may be created or modified)
- `src/game/world/poi-interiors.ts` (new: rooms → ambient volumes + reverb spaces, roofs → shelters, lights → light manager, portal visibility) and its test
- `src/game/world/door-system.ts` (only: leaves' `castShadow`, and a read-only door-open query for the portal test if the registry lacks one)
- `src/game/world/WorldBuildings.tsx`, `poi-props.ts`, `buildings-streamer.ts` (only to wire the above: register/unregister with the POI's near tier, glow, visibility toggles)
- `src/game/buildings/prefab-expand.ts` / `prefab-builder.ts` (only: emit shelter boxes for every roof piece, kit and free, if they don't yet)
- `src/game/atmosphere/ambient-volumes.ts` (only: an optional `reverb?: string` space on a volume, and a way to read the innermost volume's space) and its test
- `src/game/audio/reverb-zones.ts` (only: prefer the reverb space of the ambient volume the listener is inside over the generic `interior → room`) and its test
- `src/game/level/LevelScene.tsx` (only: hand `WorldBuildings` the ambient volumes, shelters and light manager)
- `src/content/tuning/buildings.ts` (interior ambient/environment scales, fade, portal visibility distance, lamp presets per kind: colour temperature, candela, range, cone, flicker profile, shadow wish) and `src/content/tuning/post.ts` (only `ao`, if the indoor look needs it; measure the cost)
- `tests/e2e/interiors.spec.ts` (new)
- `docs/ARCHITECTURE.md` §9.3, §9.4, §10.4 (an "Interiors (P10.5)" paragraph), §16 (rooms choose the reverb)

## Interfaces / contracts to honor
- Rooms → `AmbientVolume`s (`{ min, max, ambient, environment, fadeM, reverb }` from tuning; a room's door/window openings don't change the box) registered when a POI goes near, removed when it leaves (they're plain data: removal is fine). Rooms are axis-aligned (P10.2 guarantees a world yaw multiple of 90° for enterable buildings).
- Shelters: one `ShelterBox` per roof piece (its world AABB footprint including overhang, top at the roof's highest point), registered with the POI (near or shell tier: rain must stop under any visible roof), removed when hidden.
- No leaks: walls, slabs and roofs cast moon/sun shadows (check `castShadow`/`receiveShadow` on the shell meshes and the cascade layers they're in); confirm indoors at noon and under a full moon that no key light falls on an interior floor away from windows (screenshot + a `__DS__` luminance probe if one exists, else the `gpu` probe pattern used by `time-of-day.spec`). If the cascades can't keep it dark (e.g. far cascades too coarse), scale the key light's contribution by `1 − inside` for interior surfaces only (the kit's `exposure` 0 faces) and document it.
- Lights: each `PrefabLight` → `lights.add(def)` with the kind's preset (bulb ~2700 K, tube ~5000 K slightly green, lantern/oil-lamp ~1900 K with a flame flicker; point-like spots facing down, ranges 4–8 m, low priority vs streetlights unless the player is inside) when near; `remove()` when far. Lamps that hang from a prop (lantern) drive that prop's `flame` emissive by `LocalLight.level`; bare bulbs get a small emissive glow mesh (one instanced mesh per POI is fine).
- Shadows: door leaves (P10.4: 17 of their 21 draw calls at a POI are shadow passes; a shut leaf sits in a wall that already shades) and interior meshes and interior props cast no moon/sun shadows (the roof and walls already shade the room; P10.3 measured ~⅔ of a near POI's +73 draw calls as shadow passes); measure the saving.
- Portal-lite visibility (a system, ≥ 5 Hz, no allocation): a POI's interior meshes and interior props are visible iff the camera is inside one of its rooms (+ a margin), or the POI is near, within `portalM` (~25 m), and at least one portal (door or window opening, `PrefabRoom.portals`; an open or missing door counts, a closed door doesn't) is inside the camera frustum and faces the camera. Interior lights stay registered when near regardless (light spills out of windows).
- Debug: `__DS__.interiors.{stats(), inside(), visible(poi)}` → rooms, volumes, shelters, lights, visible interiors, camera's room; `__DS__.state().interiors`.

## Steps
- [x] s1. `poi-interiors.ts` (pure parts: volumes from rooms, shelters from roofs, portal visibility test, lamp defs from presets) + unit tests; ambient volume `reverb` + reverb-zones preference + tests.
- [x] s2. Wiring in `WorldBuildings` (register/unregister by tier; glow; visibility system); shelter boxes from the builder if missing.
- [x] s3. Light-leak check at noon and under a full moon; fix if needed; AO retune if the room reads flat (measure cost with `pnpm perf:post` or the overlay).
- [x] s4. `tests/e2e/interiors.spec.ts` (state-only, `test.slow`, both renderers): at the test prefab inside a room: `__DS__.state()` shows the ambient scale < 0.5, the reverb space is the room's, rain doesn't reach the camera (`weather=rain`, the rain's sheltered flag), the interior is visible; outside facing away from it at 30 m the interior meshes are hidden (draw calls drop); a room light is registered when near and gone when far; no console errors.
- [x] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab), both renderers: screenshots inside at night with the lamps on, inside at noon, and from outside looking in through a door at night in rain; draw calls inside vs outside. Docs; `pnpm check` green.

## Acceptance criteria
- [x] No sun or rain leaking indoors (screenshots + e2e), the room reverb and `interior` ambience inside, interior lamps lighting the rooms.
- [x] Interior draw calls culled when outside (numbers in the report and ARCHITECTURE).
- [x] `pnpm check` and `pnpm test:e2e -- tests/e2e/interiors.spec.ts tests/e2e/buildings.spec.ts tests/e2e/doors.spec.ts` pass.

## Verification commands
```bash
pnpm check
pnpm test -- interiors ambient reverb
pnpm test:e2e -- tests/e2e/interiors.spec.ts tests/e2e/buildings.spec.ts tests/e2e/doors.spec.ts
```

## Out of scope
- Rain-on-roof sound (parked by the owner until recorded rain); real POIs (P10.6); new light-manager features beyond presets; doors (P10.4, done before this).
- Dependency changes; `PROGRESS.md`.

## Blockers
_(none)_

## Resume Log
- 2026-10-31T02:10 created by orchestrator
- 2026-10-31T07:11 s1 done: poi-interiors.ts (room volumes + reverb, portals matched to doors, portal view test, lamp defs/flicker/colour from presets, glow geometry, createPoiInterior by tier) + tests; ambient volumes `reverb` + `innermost`; reverb-zones `roomSpace` preferred over interior→room; tuning `interiors`; builder `PoiBuild.shelters` (roofs + awnings) pulled forward from s2 for the tests; verified: `pnpm typecheck` ok, `pnpm lint` ok, `pnpm test` 124 files / 1023 tests passed
- 2026-10-31T07:30 s2 done: WorldBuildings creates a PoiInterior per POI (volumes + lamps near, shelters unless hidden), `world.interiors.view` (lateUpdate, 20 Hz: inside/portal test → interior visible + fade, interior casters cast only from inside), `world.interiors.lamps` (order 45: glow vertex colours, flame `userData.flame`), glow mesh + stand-in, debug `__DS__.interiors` + `state().interiors`; LevelScene hands ambient/shelters/lights; door leaves castShadow off at creation, outside leaves cast while near (they plug the wall's hole: without them the bulb lit the porch through the shut door); flame material × `userData.flame`; verified: `pnpm typecheck` ok, `pnpm lint` ok, poi-interiors tests 17 passed, dev WebGPU at the PHC: 3 volumes, 6 shelters, 2 lamps (1 lit, shadowed), inside → room reverb, rain sheltered, ambient 0.12
- 2026-10-31T07:50 s3 done: leaks checked on WebGPU High (lamps off via the new `__DS__.interiors.lamps`): noon 77° inside the ground floor and under the slate roof upstairs, 17:00 sun at 25°, Night 3 00:30 gibbous moon at 33°: no key light on interior floors away from windows (mean screenshot luminance noon 31, moon 0.9: black but for the windows); no key-light scaling needed. Found and fixed one leak: shut outside doors' leaves must cast (the bulb lit the porch through the shut door when they didn't) → they cast while near. Known: the volumetric pass's lamp haze has no shadow test, so a lit interior lamp hazes the fog outside its walls (warm glow at the house front; gone with volumetric off); dust motes now fill every roofed POI and glare round a bulb (PARTICLES_TUNING.dust, not owned). AO unchanged (rooms read with corners; no retune). Added `__DS__.interiors.cast(poi, on)` for measuring. Draws (WebGPU High 1280×800, Night 22:00 rain): yard 7 m 216 / P10.3-like (interior always shown + casting) 244 / hidden 207; 31 m facing 196 / 226 / 196; inside 236 (lamps on 260); lamps on add ~18–24 (the bulb's shadow map); verified: `pnpm typecheck` ok
- 2026-10-31T08:05 s4 done: tests/e2e/interiors.spec.ts (state-only, test.slow, both renderers): near → 3 rooms/volumes, ≥6 shelters, 2 lamps; inside the house → room house-0, ambient/environment < 0.5, space room = reverb space, rain sheltered, ambience interior > 0.9, interior visible; 30 m out facing away → hidden, fewer POI meshes, rain unsheltered, ambient 1; facing the house at 30 m → still hidden and (local only) draw calls culled < shown+casting (WebGL 216 < 253, WebGPU 221 < 258); 400 m → 0 lamps, 0 volumes; no console errors; verified: `pnpm exec playwright test tests/e2e/interiors.spec.ts tests/e2e/buildings.spec.ts tests/e2e/doors.spec.ts` → 6 passed (40 s; a first run after a fresh build timed out once on buildings [webgl] waiting 60 s for Click to begin with 4 workers loading at once; passed alone in 30 s and in the rerun)
- 2026-10-31T08:30 s5 done: Playwright MCP (dev :5180, 1280×800, High), WebGPU and WebGL alike: inside at 22:00 with the bulb (warm room, glow blooms), inside at noon (lamps off: dim blue fill, no sun on the floor), from outside through the opened front door at night in rain (lit room, light on the porch); no console errors; no shader compile in play on WebGL walking in from 400 m and inside (?debug hitch log). Draws (WebGPU / WebGL, lamps off/on): 7 m before the house 216/234 · 214/232 vs shown+casting 244/269 · 242/267; 31 m facing 196/215 · 191/210 vs 226/252 · 221/247; inside 236/260 · 233/257. Docs: ARCHITECTURE §9.3 (interiors, ambient volumes), §9.4 (shelters), §10.4 (Interiors (P10.5) paragraph), §16 (rooms choose the reverb); verified: `pnpm check` exit 0 (124 files, 1023 tests), e2e trio 6 passed
