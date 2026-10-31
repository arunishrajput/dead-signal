---
id: P10-T4-doors
task: P10.4
status: in_progress  # pending | in_progress | done | blocked | abandoned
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
- [ ] s2. Leaves, kinematic bodies, swing system, blocking test, parking with the POI; events.
- [ ] s3. The use ray on `interact`; sounds and noise; debug hooks.
- [ ] s4. `tests/e2e/doors.spec.ts` (state-only, `test.slow`, webgl + webgpu, CI-capable): at the test prefab (`?spawn=phc-hostel` or a marker near a door), walking into a closed door stops the player (feet don't cross the door plane); `__DS__.doors.use(id)` (or a simulated interact while facing it) opens it; the player then walks through (feet cross the plane); the locked door stays shut and logs a `door:locked`; events arrive in order; no console errors. "Walk" by the same means other specs use (simulated input or the player's debug move).
- [ ] s5. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab), both renderers: screenshots of a door half open and of the player passing through; listen-free checks of the sound triggers (audio meter or event log). Docs paragraphs; `pnpm check` green.

## Acceptance criteria
- [ ] E2E: open a door, walk through (both renderers); a closed door blocks; a locked door stays shut.
- [ ] Doors creak/knock with spatial sounds and emit noise and bus events; no colliders removed in play; no console errors.
- [ ] `pnpm check` and `pnpm test:e2e -- tests/e2e/doors.spec.ts tests/e2e/buildings.spec.ts` pass.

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
_(none)_

## Resume Log
- 2026-10-31T02:00 created by orchestrator
- 2026-10-31T06:32 s1 done: game/world/doors.ts (state machine, ease in/out, slam ease-in with time ∝ √share, side away from user, rattle, leaf pose about the swing-side face, mirrorLeafZ) + 21 unit tests; content/tuning/doors.ts, content/audio/doors.ts, content/schemas/doors.schema.ts (test prefab already has a locked and an open door: no edit); verified: pnpm typecheck → ok; vitest run src/game/world/doors.test.ts → 21 passed; pnpm test → 122 files passed; pnpm lint → ok
