---
id: P10-T4-doors
task: P10.4
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-31
---

# Brief: hinged doors (open, close, slam, locked) with sounds, events and a use action

## Goal
Every door in a built POI (`PoiBuild.doors`, P10.2: stable EntityIds, hinge, yaw, size, initial `closed`/`open`/`locked`) gets a **plank leaf** (`doorLeafGeometry`, P10.1) on a **kinematic** Rapier body that blocks the player when shut, swings open and closed with a weighty ease, can be **slammed** (the Director, P14) and refuses to open when **locked** (a rattle). Doors creak and knock through the audio engine (Kenney's `sfx/door-open-*`, `sfx/door-close-*`, `sfx/latch-metal-01`, `sfx/creak-wood-*`) and announce themselves on the typed event bus (noise for P13's hearing, stingers for P14). The player opens and closes a door by looking at it within reach and pressing **interact** (left mouse / pad X; P11 later generalises this into the interaction system). Doors expose a read-only registry for P13's navmesh links.

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §6 (Scheduler), §8 (Events: how events are declared in `game/events.ts`), §10.4 (Kit: `doorLeafGeometry` and the mirrored left-hinged leaf; Prefabs: `PrefabDoor`; Placement and streaming: how `WorldBuildings` makes and parks colliders), §10.5 (EntityIds, world deltas), §12 (Physics: KCC, collision groups, **never remove colliders/bodies in play: park them**), §13 (input actions), §16 (audio: spatial one-shots, the sound bank, noise events)
- `src/game/world/WorldBuildings.tsx`, `poi-colliders.ts`, `buildings-streamer.ts` (P10.3), `src/game/buildings/kit.ts` (`doorLeafGeometry`), `prefab-expand.ts` (`PrefabDoor`)
- `src/game/player/body.ts`, `controller.system.ts` (how the KCC meets kinematic colliders), `src/game/player/noise.ts` (noise events)
- `src/game/audio/sound-bank.ts`, `game-audio.ts`, `ambience.ts` (how a spatial one-shot is played from game code), `src/content/audio/*` (where sound sets live)
- `src/game/events.ts`, `src/content/input/bindings.ts` (`interact`), `src/game/input/game-input.ts`

## Files owned (ONLY these may be created or modified)
- `src/game/world/doors.ts` (new: pure door state machine and swing maths) and its test
- `src/game/world/door-system.ts` or `WorldDoors.tsx` (new: leaves, kinematic bodies, the swing system, the use ray, sounds, events, debug), mounted from `WorldBuildings.tsx` (you may edit `WorldBuildings.tsx` only to hand it the built POIs' doors and near/far tier changes)
- `src/content/tuning/doors.ts` (new: swing times, ease, slam speed, reach, creak odds, noise radii) and `src/content/audio/doors.ts` (new: the sound sets by event) with their zod schemas in `src/content/schemas/`
- `src/game/events.ts` (only: add `door:opened`, `door:closed`, `door:slammed`, `door:locked` (a try on a locked door) with `{ id, pos }`)
- `src/game/audio/*` (only where a door sound must be routed, if the existing sound bank can't play an arbitrary `sfx/…` at a position from an event: keep it minimal)
- `src/content/pois/test-prefab.ts` (only: make one of its doors `locked` and one `open` so all states are exercised)
- `tests/e2e/doors.spec.ts` (new)
- `docs/ARCHITECTURE.md` §10.4 (a "Doors (P10.4)" paragraph), §8 (the new events)

## Interfaces / contracts to honor
- Door state: `closed | opening | open | closing | locked`; `angle` 0 (shut) … `openRad` (default ~100°), swinging **away from the player** who opens it (decide the side from the player's position relative to the door plane when it starts opening; a door opened from inside swings in, etc.: if the kit's frame only allows one side, say so and pick the side the frame allows). Swing ~0.9 s with ease-in-out; a slam closes in ~0.18 s.
- Blocking: the leaf's collider (`COLLISION.worldStatic` or `interactable` per §12's groups: it must block the KCC and be hit by the use ray and occlusion rays) on a `kinematicPositionBased` body, moved with `setNextKinematicRotation/Translation` each fixed step. Before each step of a swing, test the leaf's swept box against the player's capsule (`intersectionWithShape` or a shape cast); if it would hit the player, hold (or reverse an open), never push the player through walls.
- Bodies and colliders are created once per POI when it first goes near and **parked** with the POI's colliders when it leaves (P10.3's tier changes), never removed in play.
- Drawing: one `Mesh` per leaf sharing the leaf geometry per (width, height) and the kit materials (or an `InstancedMesh` per POI if it measures better: report draw calls either way); a leaf's matrix follows its body.
- Use: in a `lateUpdate`/`update` system, on `interact` pressed, cast a ray from the camera ≤ reach (2.2 m, §12 interaction ray) through `engine/physics/queries` (or directly, budgeted); a hit on a leaf collider toggles that door (open ↔ close; locked → rattle + `door:locked`). Export `doors.use(id, from)`, `doors.slam(id)`, `doors.lock(id, locked)`, `doors.state(id)`, and a read-only `doorLinks(): readonly { id; position; open: boolean; locked: boolean }[]` for P13.
- Events + audio: opening plays `sfx/door-open-*` at the hinge (+ a creak with some odds, `sfx/creak-wood-*`), closing `sfx/door-close-*` at the end of the swing, a slam a loud close with a noise event of a larger radius, a locked try `sfx/latch-metal-01`. Every door sound also emits a `noise:emitted` like footsteps do (radius from tuning).
- Persistence: state lives in a registry keyed by EntityId so P12's world-deltas SaveSlice can read/write it later; no SaveSlice now (note it in ARCHITECTURE).
- Debug: `__DS__.doors.{list(), state(id), use(id), slam(id), lock(id, on)}`, `__DS__.state().doors`.

## Steps
- [x] s1. `doors.ts` (pure: states, swing curve, side choice, slam, locked tries) + unit tests; tuning and audio content + schemas.
- [x] s2. Leaves, kinematic bodies, swing system, blocking test, parking with the POI; events.
- [x] s3. The use ray on `interact`; sounds and noise; debug hooks.
- [x] s4. `tests/e2e/doors.spec.ts` (state-only, `test.slow`, webgl + webgpu, CI-capable): at the test prefab (`?spawn=phc-hostel` or a marker near a door), walking into a closed door stops the player (feet don't cross the door plane); `__DS__.doors.use(id)` (or a simulated interact while facing it) opens it; the player then walks through (feet cross the plane); the locked door stays shut and logs a `door:locked`; events arrive in order; no console errors. "Walk" by the same means other specs use (simulated input or the player's debug move).
- [x] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab), both renderers: screenshots of a door half open and of the player passing through; listen-free checks of the sound triggers (audio meter or event log). Docs paragraphs; `pnpm check` green.

## Acceptance criteria
- [x] E2E: open a door, walk through (both renderers); a closed door blocks; a locked door stays shut.
- [x] Doors creak/knock with spatial sounds and emit noise and bus events; no colliders removed in play; no console errors.
- [x] `pnpm check` and `pnpm test:e2e -- tests/e2e/doors.spec.ts tests/e2e/buildings.spec.ts` pass.

## Verification commands
```bash
pnpm check
pnpm test -- doors
pnpm test:e2e -- tests/e2e/doors.spec.ts tests/e2e/buildings.spec.ts
```

## Out of scope
- The general interaction system, prompts/crosshair UI, inventory, keys (P11); navmesh (P13); the Director's use of slams (P14); saving door states (P12).
- Interior lights, ambient volumes, shelters, culling (P10.5); real POIs (P10.6).
- Dependency changes; `PROGRESS.md`.

## Blockers
- 2026-10-31 (s2/s3, the mount): the door system needs the game's **event bus** (it emits `door:*` and `noise:emitted`) and the **input layer** (`interact` pressed, for the use ray) where the brief mounts it, `WorldBuildings`, and that component gets neither. `LevelScene` holds `events` but doesn't pass it to `<WorldBuildings>`, and it has no `input` at all: GameRoot passes `input` only to `<Player>`. **Tried:** a context (`LevelEnv` carries no bus and no input, and `level-env.ts` isn't owned) and a global (none exists, by design). Mounting it from somewhere else needs non-owned files too. **Need** one of these:
  - (a) Ownership of `src/game/level/LevelScene.tsx` and `src/game/GameRoot.tsx` for prop threading only, about 6 lines: `LevelSceneProps` gains `readonly input: GameInput` (`@game/input/game-input`), `<WorldBuildings … events={events} input={props.input} />`, and GameRoot's `<LevelScene … input={input}>`.
  - (b) The orchestrator makes that edit and adds `readonly events: GameEventBus; readonly input: GameInput;` to `WorldBuildingsProps`. They stay unused until the mount.
  Everything else for s2/s3 is built, tested headless and committed in owned files (Resume Log). After this, the remaining work is the mount (plan below), then s4 and s5.

## Resume Log
- 2026-10-31T02:00 created by orchestrator
- 2026-10-31T06:32 s1 done: game/world/doors.ts (state machine, ease in/out, slam ease-in with time ∝ √share, side away from user, rattle, leaf pose about the swing-side face, mirrorLeafZ) + 21 unit tests; content/tuning/doors.ts, content/audio/doors.ts, content/schemas/doors.schema.ts (test prefab already has a locked and an open door: no edit); verified: pnpm typecheck → ok; vitest run src/game/world/doors.test.ts → 21 passed; pnpm test → 122 files passed; pnpm lint → ok
- 2026-10-31T06:41 s2+s3 built except the mount (left unticked: nothing is mounted yet): `game/world/door-system.ts` (`createDoorRegistry`: one leaf mesh per door with the geometry shared per size/mirror/indoor and the kit's wood (partition doors, whose hinge is inside a room, take the dry, faded interior set); kinematic body + cuboid on `COLLISION.worldStatic`, created on the POI's first `activate`, parked/put back, removed only in `dispose`; a fixed step with a blocking probe (the leaf box grown `blockMarginM` 0.1 m toward the face it moves to, `intersectionWithShape` against PLAYER/CREATURE; a hit holds the step); `door:*` + `noise:emitted` (open at the hinge, close/slam/locked at the latch); `use/slam/lock/state/byCollider/doorLinks/list/stats/log`; `registerDoorSystems`: `world.doors` fixed −20, `world.doors.draw` update 5 (alpha interpolation), `world.doors.use` update 20 (eye ray ≤ 2.2 m on `interact`), `__DS__.doors.{list,state,use,slam,lock,aimed,links}`, `__DS__.state().doors`); `door-system.rapier.test.ts` (7 headless tests with the real KCC: a shut door stops the player (closest ≥ radius), opened it swings in, away from them, and they walk through; a closing door holds on the player in the doorway, then shuts with `door:closed`; locked rattles and stays shut; slam → `door:slammed` + 15 m noise; park/activate keeps the collider count and the ray through the doorway; the side follows the user); `game/events.ts` (`door:opened|closed|slammed|locked { id, pos }`); `game/audio/door-audio.ts` + `scene-layers.ts` wiring (temporary spatial emitters on sfx, creak by odds, `__DS__.state().doorAudio`); `useDoor` renamed `operateDoor` (Biome's hook rule); `blockMarginM` 0.08 → 0.1 (a sprint step per fixed step); verified: pnpm check → typecheck/lint/layers ok, 123 files, 1002 tests passed
- Mount plan for whoever resumes (`WorldBuildings.tsx`): props `events`, `input`; pin the camera at mount, `const [camera] = useState(useThree((s) => s.camera))`; in the effect, `const doors = createDoorRegistry({ world: physics, rapier, surfaces, events, user: pose, parkDropM: T.parkDropM })` and push `registerDoorSystems(scheduler, doors, { world: physics, rapier, input, camera })` onto the removers; in `finish()`, `doors.addPoi(e.poi, b.build.doors, b.build.rooms, { shell: k.shell.materials.wood, interior: k.interior.materials.wood })`: shell meshes go into `shell`, interior ones into `interior` and `e.faded`; in `apply()`, `doors.activate(e.poi)` / `doors.park(e.poi)` beside the colliders' activate/park; in `warm()`, add `'wood'` to the interior stand-ins when any prefab has doors; in cleanup, `doors.dispose()` before the kit materials go. Then s4 (e2e: `__DS__.doors.list()` gives hinge, outward, center; `__DS__.state().doors.log` gives the event order; `__DS__.state().doorAudio.played` gives the sounds) and s5 (browser check on both renderers, draw calls, ARCHITECTURE §10.4 "Doors (P10.4)" and §8 events, noting there is no SaveSlice until P12)
- 2026-10-31T07:30 orchestrator: blocker resolved with option (b): `WorldBuildingsProps` now has `events: GameEventBus` and `input: GameInput`, threaded from GameRoot through LevelScene (commit after b3961e5). Continue with the mount, then s4 and s5.
- 2026-10-31T07:50 s2+s3 done: mounted from `WorldBuildings` (registry per mount, `registerDoorSystems`, leaves hung in shell/interior (+ `e.faded`), `doors.activate/park` beside the colliders, interior `wood` stand-in in the warm-up, camera pinned at mount, dispose before the materials); verified in the browser (dev :5180, `?level=world&spawn=phc-hostel`), WebGL and WebGPU: walking into the shut front door stops the feet at 0.343 m from its plane (capsule 0.3 + leaf 0.0225 + skin 0.02), `interact` pressed while facing it → use ray hits it → `door:opened`, open + creak played (`doorAudio.played`), walked through; 145 m away the POI goes `shell` and all 5 door bodies are parked, back near they are active; no new shader programs after loading; 0 console errors on both; pnpm typecheck + lint → ok
- 2026-10-31T08:05 s4 done: `tests/e2e/doors.spec.ts` (state only, `test.slow`): 5 door bodies near the spawn; walking into the shut front door stops the feet 0.342 m short of its plane; facing it, `interact` (the use ray, `aimed()` first) opens it; walked through to −2.22 m; used from inside it shuts (`door:closed`); the locked shop door returns `locked`, stays shut at 0°; log = opened, closed, locked in order; door audio open 1, close 1, locked 1 (creak by odds); no console errors; verified: `pnpm exec playwright test tests/e2e/doors.spec.ts tests/e2e/buildings.spec.ts` → 4 passed (webgl 39.9 s, webgpu 20.1 s); `CI=1 … doors.spec.ts --project=webgl` → passed (1.0 min)
- 2026-10-31T08:20 s5 done: Playwright MCP on `pnpm dev --port 5180`, both renderers. Screenshots in `.playwright-mcp/`: `p10-4-webgl-door-open.png`, `p10-4-webgl-door-half.png` (front door ~54° open inward, noon), `p10-4-webgl-through.png`, `p10-4-webgpu-door-half.png`, `p10-4-webgpu-through.png`. Sounds checked without listening via `__DS__.state().doorAudio.played` (open, creak, close, locked) and `__DS__.state().doors.log`. Draw calls (High, leaves hidden vs shown): at the POI WebGL 205 → 226 and WebGPU 211 → 232 (+21; 17 of them shadow passes, 209 with the leaves not casting); at 145 m (shell tier, door bodies parked) WebGL 216 → 224. I kept plain meshes: an InstancedMesh would need new instanced material variants to compile, and mirrored leaves can't share an instance. Note: the POI was already above PRD §6.1's 200 at 1 m before the doors. No program compiles after loading; 0 console errors on both. Docs: ARCHITECTURE §10.4 "Doors (P10.4)" (notes there is no SaveSlice until P12) and §8 (the four events). Verified: pnpm check → typecheck, lint, layers (478 files) ok, 123 files / 1002 tests passed.
