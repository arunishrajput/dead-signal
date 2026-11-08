# ADR-0019: Buildings: a code-generated kit batched per slot, prefabs as data built in slices, interiors as rooms, shadow cameras that name what they see
- **Status:** Accepted
- **Date:** 2026-11-07 · **Phase:** P10
- **Refines:** ARCHITECTURE §10.4 (POIs and buildings), §9.3 (lighting and shadows: render layers), §9.4 (shelters), §12 (pooled colliders), §16 (interior reverb); ADR-0013 (streaming), ADR-0015 (budgeted cascades, the lamp pool)

## Context
Phase 10 puts buildings into the open world (BUILD_PLAN P10.1–P10.8): a kit, a POI prefab format, enterable interiors, doors, interior lighting and culling, and three POIs dressed (Bhola Dhaba, the bazaar, the Bhairav Mandir). What shaped the design:
- **No 3D artist.** Every building has to come from data Claude can write and check, as the vehicles and props do (ADR-0004).
- **Draw calls are the tightest budget.** PRD §6.1 counts the scene pass *with its shadow maps* (WebGL Low ≤ 120, Medium ≤ 200, High ≤ 300), and WebGL already sat at 112/120, 192/200 on the P8.5 route before any building. A naive building is a mesh per piece, drawn once per cascade too.
- **Streaming's 2 ms cap** (ADR-0013): building a POI can't hitch play, on either renderer.
- **Rapier 0.19.2 corrupts its state when colliders are removed in play** (Known Issues): doors and buildings that come and go must pool their bodies.
- **Interiors have to change the feel, not just the geometry:** the exit demo walks from the forest into the bazaar at night, through the dhaba's creaking door, and the rain stops and the reverb changes.

## Decision
- **The kit is generated in code on a 1 m grid** (`game/buildings/kit*.ts`, data `content/buildings/kit.ts`): walls with door, window and shopfront cuts, slabs, stairs, three roof styles, balconies, shutters, pillars, chhajjas, each emitting geometry per **material slot** (8: paint, masonry, concrete, wood, metal, tin, slate, glass), box colliders and openings. Pure and unit-tested.
- **Batched one geometry per slot** (`batchKit`, `createKitBatcher`), separately for a POI's shell and its interior, with UVs in metres from the placed face (so textures run on across pieces) and vertex attributes for what would otherwise be per-piece materials: `exposure` (0 indoors … 1 outdoors: wetness, moss and streaks), `paint` (lime-wash colour and peel) and `ground` (the grime band). One `MeshStandardNodeMaterial` per slot, shared by every building; weathering masks come from the baked noise texture, not MaterialX noise (walls fill the screen in town).
- **A POI is data** (`PoiPrefabSchema`, `content/pois/`): buildings as footprints and storeys, free kit pieces, props, lights, decals, doors, rooms, markers, hide spots, triggers, audio zones. `expandPrefab` turns it into world space with EntityIds (`poi:dhaba/door:back-room`); an enterable building must stand at a world yaw that is a multiple of 90°, because rooms are axis-aligned boxes. Props are Blender generators merged per material per POI; signs, posters and calendars are painted once into one canvas atlas.
- **Built in slices, streamed by distance:** one generator per POI (`buildPoi` → `mergePoiProps` → hanging the result, every step small enough for the 2 ms cap, colliders a few dozen a frame in play), nearest first, one job at a time; tiers `hidden`, `shell` and `near` (≤ 120 m) with a dithered 15 m fade; a POI stays built until unmount.
- **Doors** are a registry by EntityId over a pure state machine (closed, opening, open, closing, locked; slam; the swing away from whoever opens it), their bodies parked, never removed; each door may set its own creak chance (the dhaba's back-room door always creaks).
- **Interiors are rooms, not a separate level:** each room is an ambient volume while near (the sky's fill and reflections fade out, the reverb is the room's, the ambience goes `interior`); every roof and awning is a **shelter** (rain, motes and drips stop under it); lamps come from the existing light pool. An interior is drawn only from inside or through one of its portals (a door, window or shopfront in a room's outside wall) within 25 m.
- **Every shadow camera names what it sees** (`engine/render/layers.ts`, `cascadeLayers`, `lampShadowLayers`), instead of `enableAll()`: `interior` (partitions, interior props and decals, partition doors) is in no cascade, only the lamps' and the torch's shadows; `detail` (merged exterior props) only the near cascades; `plug` (outside door leaves) the near cascades and always the nearest, so a shut door keeps the sun out on Low; a shell casts into the sun's cascades only within the tier's shadow distance + 40 m.

## Consequences
- ✅ A building costs about one draw per slot it uses, shell and interior apart, plus its props' materials: the whole kit catalogue draws in 8 calls. Three dressed POIs, enterable, with doors, rooms, shelters and lamps.
- ✅ Indoors reads as indoors: rain stops at the eaves, the reverb and ambience change, lamps light the room and the torch casts furniture shadows.
- ✅ P10.8's draw-call pass (P10-T8b) brought WebGL back under PRD §6.1 on the route and in full look-arounds, schedule weather and storm (route v4, flown in, `docs/PERF_LOG.md`): WebGL peaks Low 108 (storm 111) / 120, Medium 178 (182) / 200, High 281 (291) / 300, Ultra 315 / 450; WebGPU 108, 180, 283, 317 against 150, 250, 400, 600. The interiors out of the cascades were the largest single saving (−14 to −27 at the dhaba's hall); the tightest margins are WebGL Low and High in a storm, 9 draws. Streaming max ≤ 1.8 ms (cap 2) after slicing the props merge, the hanging of a build and the colliders.
- ⚠️ **A partition doesn't stop the sun** (it's interior): no shipped POI has one near a sunlit window; a POI that adds one has to recheck for leaks or put those walls in its shell.
- ⚠️ **Unshadowed lamps light through walls** within a reduced range until a per-room light mask (P18).
- ⚠️ At sunset, a far POI's long shadow appears as you cross the sun's reach (80 m on Low, up to 180 m on Ultra).
- ⚠️ The same pass took savings outside the buildings: Medium now draws one tree model per species (as Low; no repetition picked out in stills, not yet judged on a walk), and Low's larger grass patches cost +5.9 MiB of baked grass geometry on every tier.
- ⚠️ 9 draws of margin on WebGL Low and High in a storm: whatever P11–P14 add to the scene (items, creatures) has to be counted there. Left on the table: every transparent double-sided particle mesh draws twice (three's `forceSinglePass`), up to 6 draws in a storm.
- ⚠️ Rapier's world grows its storage once a session at about its 990th collider, a 1.1–1.9 ms creation whatever the box; a collider part never shares a frame with a build slice, but pooling POI colliders at load (as the terrain's are) would take it off play altogether.
- ⚠️ The buildings' materials compile behind the loading screen (+~2 s on WebGL with a warm cache), and CI's software-GL shards grew from 15–17 to 22–37 min over the phase: watch the shard times.
- Follow-ups: per-room light masks and warming every shadow variant (P18); a SaveSlice for door state (P12); doors in the navmesh (P13).

## Alternatives considered
- **Buildings modelled in Blender:** no artist, slow iteration, a large download per building, and no way to cut an opening where a prefab wants one. Blender stays for props, which are reused across POIs.
- **Instancing kit pieces:** a draw per piece type × material × shadow pass; batching per slot is one draw per slot whatever the piece count, and the prefabs are static.
- **Interiors as separate scenes behind a load:** breaks the open world's continuity and the walk-in demo; rooms as volumes cost nothing outside.
- **Real portal culling (cells and portals, a BSP):** overkill for one- and two-room buildings; the portal-lite test (inside, or a facing portal within 25 m) culls the interiors that matter.
- **Removing colliders as POIs stream out:** Rapier 0.19.2 corrupts its state; parking 10 km down is cheap and safe.
- **Keeping every caster in every cascade and cutting elsewhere** (fewer trees, coarser grass): the interiors alone were 76 of the hall's draws on Medium and 140 on High, nearly all shadow passes the sun could never land.
