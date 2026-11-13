---
id: P14-T4-pishach
task: P14.4
status: done  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-a6fa175b072471e12"
created: 2026-11-12
---

# Brief: the Pishach pack: alpha, flank, encircle; light-averse; scent; the wounding blow; a real body

## Goal
The second creature of the roster (GDD §8.2): the **Pishach**, a pack of 3–5 with one alpha that hunts by ear and by scent along the river. Where the Chudail stalks alone, the pack **encircles**: two flank wide, one holds in front and screeches to draw your light, one closes from behind. They hate light: the **focus beam freezes** one for 3 s, **fire** (a lit diya's circle) makes them flee, they **won't cross salt**, and ordinary light only **slows** them by 20 %. Their blow **wounds** (a limp for a minute); a second blow while wounded kills. This replaces P14.2b's stand-in brain and body.

## Read first
- `CLAUDE.md` (TSL only, both renderers, no per-frame allocation, dispose, layers), `docs/CONVENTIONS.md`
- `docs/GDD.md` §8.2 (the pack), §7.6 (salt, diya, mashaal), §7.7 (harm: wound, then death), §8.1 (the Chudail, for contrast), §13 (visual direction)
- `docs/ARCHITECTURE.md` §15 (AI: the engine core, memory, **the creature runtime**, **creature kinds (P14.2b)**, the Chudail's brain, the body, footprints)
- `src/game/ai/creature.ts` (`CreatureSim`, `CreatureBrain`, `CreatureWorld`, `PlayerView`), `src/game/ai/creature-runtime.ts` (`CreatureKindDef`, `stun`, `hitPlayer`, wards, movers, `speedScale`), `src/game/ai/kinds.ts`, `src/game/ai/Creatures.tsx` (how bodies mount, `BodySharing`, `CreatureWarmup`)
- `src/game/ai/chudail/brain.ts` + `brain.test.ts` (the pattern: an `engine/ai/hfsm` brain over `CreatureWorld`, a fake world in tests), `src/engine/ai/{hfsm,perception,steering,scent}.ts`, `src/content/tuning/ai.ts` (`AI_TUNING.scent`)
- `src/content/creatures/pishach.ts` (P14.2b's starting tuning: yours to extend), `src/game/ai/pishach/{brain,kind,PishachBody}.tsx?` (the stand-ins you replace)
- `src/game/ai/body/` (the Chudail's procedural animation: IK, stride, wrong-motion; reuse what fits), `src/game/protections/wards.ts` (diya circles hold `pishach`; salt lines too, and the runtime already stops them at lines)
- `src/game/audio/oneshots.ts` + `sound:requested` in `src/game/events.ts` (play a recorded sound at a point), `docs/ASSETS.md` (sound sourcing: **CC0 recordings, not synthesis**; the owner rejected synthesized natural sounds), `assets/manifest.json`, `scripts/assets/`
- Memory notes for workers: verify with **`pnpm check`** (bare `tsc --noEmit` skips the app config); in a worktree, `pnpm` needs `--config.verify-deps-before-run=false`; run your own dev server on a private port (`pnpm dev --port 5186`) and **private headless Playwright scripts**: the Playwright MCP browser is shared with the orchestrator and another worker; the worktree's symlinked `node_modules` is outside Vite's `server.fs.allow` (KTX2 textures 403): a throwaway Vite config adding the main checkout's `node_modules` fixes it.

## Files owned (ONLY these may be created or modified)
- `src/game/ai/pishach/**` (the brain, the pack coordinator, light aversion, scent use, the kind factory `kind.ts`, the body `PishachBody.tsx` and any helpers, all their unit tests)
- `src/content/creatures/pishach.ts` (every number; add `PISHACH_ZONES` (see contracts))
- `assets/manifest.json` and `assets/fetch.lock.json` (only to add the Pishach's sounds, and a body model if you make one), `public/assets/**` new files for them, `scripts/blender/pishach*.py` if you build a body in Blender
- `tests/e2e/pishach.spec.ts` (new)
- `.claude/briefs/P14-T4-pishach.md` (this file)

Not: `creature.ts`, `creature-runtime.ts`, `kinds.ts`, `Creatures.tsx`, the Chudail, `events.ts`, `GameRoot.tsx`, the Director, `game/audio/**`, `package.json`, `PROGRESS.md`, `docs/**` (write **Docs notes** below instead). Need another file or a runtime change? Write it under Blockers and stop that step (keep going on others).

## Interfaces / contracts to honor
```ts
// src/game/ai/pishach/kind.ts: keep the signature (kinds.ts calls it once per runtime; state a
// pack shares lives in this closure).
export function createPishachKind(): CreatureKindDef;

// src/game/ai/pishach/PishachBody.tsx: keep these exports and props (Creatures.tsx mounts them and
// its warm-up draws one stand-in with `shared` at load).
export type PishachBodyProps = { readonly pose: CreatureBodyPose; readonly debugId?: string; readonly shared: PishachBodyShared };
export type PishachBodyShared = { /* your materials, geometry, model refs */ dispose(): void };
export function createPishachBodyShared(): PishachBodyShared;
export function PishachBody(props: PishachBodyProps): ReactElement | null;
//   A body NEVER disposes what's in `shared` (WebGL rebuilt every program at each spawn otherwise:
//   ~0.9 s); it registers `ai.body.anim:<id>` (update, order 40) and poses from `pose` (local to
//   its parent: the runtime writes world coordinates; the warm-up's are local to its group).
//   Budget: at most 2 draws per member in the main pass; cast on RENDER_LAYERS.detail only.

// src/game/ai/pishach/pack.ts: for the Director (the orchestrator wires it).
/** Spawns a pack of `count` (default: the tuning's range) around `at` on the navmesh, one alpha; returns their ids. */
export function spawnPack(runtime: CreatureRuntime, at: Vec3, rand: () => number, count?: number): string[];

// src/content/creatures/pishach.ts: where packs may be met (GDD §8.2: Kaal Ghat, the riverbank, the
// PHC morgue, low forest by the river), for the Director's spawn rules; Night 2 onward.
export const PISHACH_ZONES: readonly { readonly id: string; readonly x: number; readonly z: number; readonly radiusM: number }[];
export const PISHACH_FROM_NIGHT = 2;
```
What the runtime gives you (P14.2b, don't change it; ask under Blockers if you need more):
- `CreatureWorld`: `player` (`x, y, z, eyeM, yawRad, crouched, light01, hidden, alive, torchLit, torchFocused, wounded`), `nowS`, `hour`, `rand`, `pathTo`, `pointNear`, `hideSpotsNear`, `catchPlayer`, **`hitPlayer(sim)`** (`'wounded' | 'killed' | 'none'`: the first blow wounds, a second while wounded kills, none while the creature is stunned), `despawn(sim, 'dawn' | 'repelled' | 'withdrawn')`, **`warded(sim, x, z)`** (inside a diya's circle: fire), **`stun(sim, seconds, 'beam')`** (holds it, no blows; announces `creature:stunned`), and `cry`/`searched` (Chudail's; don't use).
- `CreatureSim`: `mover` (path, `mode` still/creep/walk/run/sprint, `arrived`, `pathCount`), `gait` (upright/crawl), `action`, `lookAt`/`looking`, `wrongness`, `memory` (awareness, `lastKnown`, `seenEntering`), `seesPlayer`/`sight`/`heard` (perception runs for you at 10 Hz with **your tuning's** senses), `state`/`label` (set them: the debug overlay and `creature:state-changed` read them via your `onState`), `holdUntilS`, **`stunnedUntilS`**, **`speedScale`** (set 0.8 while lit: the runtime scales the mover).
- Salt lines already stop them in locomotion (`wards.crosses(..., 'pishach')`); diya circles are `world.warded`.
- Sounds: emit `sound:requested { asset: 'sfx/pishach-…', pos, falloff: 'voice' | 'far' }` (the scene plays it; first use loads it). Every sound must be a **CC0 recording** added through the asset pipeline (`pnpm assets:fetch --only …`, `pnpm assets:build --only …`), credited in the manifest; no synthesis.

## Steps
- [x] s1. The pack coordinator (pure, unit-tested): packs by id with an alpha; per tick, ring slots round the player (front hold, two wide flanks, rear) assigned by each member's bearing, the ring tightening with time; who's allowed to strike (from outside the player's view, one at a time, a cooldown); what a member does when the pack has no contact (follow the **scent**: the player's path from the last `scentS`, `engine/ai/scent.ts`, pushed at `AI_TUNING.scent.hz` from your kind's closure). Spawn with `spawnPack`.
- [x] s2. The brain (an `engine/ai/hfsm` like the Chudail's), unit-tested with a fake `CreatureWorld`: prowl (scent, listening), encircle (take the slot, the alpha holds in front and screeches to draw the light), strike (close, `hitPlayer` within `hitM`, then hit-and-run back to the ring), **freeze** (focus beam: `torchFocused` and the member inside the beam's cone and range with a clear line → `world.stun(sim, beamFreezeS, 'beam')`; one at a time; a short immunity after so the beam can't pin one forever), **flee** fire (`warded` → run out of the circle, regroup), slowed by light (`speedScale = litSpeedScale` while lit by the torch or a lamp-lit player within its sight), leave at dawn / repelled / withdrawn. Pack members never stack on one spot.
- [x] s3. The body: a gaunt, ash-grey, crouching humanoid low to the ground (long arms used as front legs at speed, a jutting head, ribs; wet in the rain like the Chudail's materials) with procedural animation (a crouched lope, an all-fours run, the screech pose, the strike lunge, a freeze: rigid and trembling in the beam), within 2 draws per member; or a CC0 base adapted in Blender as P13.5 did (`docs/ASSETS.md`). Keep `PishachBodyShared` shared and never disposed by a body.
- [x] s4. Sounds: the alpha's screech, a snarl/breath for nearby members, the blow's hit; CC0 recordings through the pipeline; played with `sound:requested`.
- [x] s5. E2E `tests/e2e/pishach.spec.ts` (state-only, CI-capable, `test.slow`): at `?level=world&spawn=kaal-ghat&time=22:00` with the Director locked (`__DS__.director.lock(true)`, it is locked in test builds anyway), `spawnPack` through a debug hook you expose (e.g. `__DS__.pishach.pack(n)` in your kind's closure, or via `__DS__.spawn('pishach')` × n: your call), wait for the navmesh (`__DS__.nav.ready`), assert they **encircle** (members end up on different sides of the player: bearings spread over ≥ 180°, within the ring's radius) and that holding the focus beam on one (`__DS__.input.hold('focusBeam')` with the torch on, facing it via `__DS__.teleport` yaw) **freezes** it (`creature:stunned` by `beam`, its speed 0 for ~3 s); a blow wounds (`state().wound.wounded`), a second kills (`state().flow === 'dead'`). Keep it under 60 s locally.
- [x] s6. Runtime check on your own port (WebGPU and `?renderer=webgl`): screenshots of a pack at the ghat at night in the torch, one frozen in the beam; draw calls with a pack of 5 (count them: `__DS__.perf().drawCalls` before/after) and frame time; 0 console errors; no hitch when the pack first appears (the warm-up draws a `PishachBody` stand-in at load: check `__DS__.hitches()`).
- [x] s7. `pnpm check` green; commit per step (`feat(ai): … [P14.4/sN]`); fill **Docs notes**; status done.

## Acceptance criteria
- [x] E2E: a pack spawned at the ghat encircles; the focus beam freezes one; a blow wounds, a second kills. (Passes on both renderers with Blocker 1's `maxNear: 6`; fails without it.)
- [x] Unit tests for the coordinator (slots, assignment, one striker at a time) and the brain (freeze, flee fire, slowed by light, hit-and-run).
- [x] Both renderers: the body reads as a crouching, gaunt thing in the torch; a pack of 5 costs ≤ 10 main-pass draws (+ shadows only on the detail layer); no hitch at its first appearance; 0 console errors.
- [x] `pnpm check` passes.

## Verification commands
```bash
pnpm check
pnpm --config.verify-deps-before-run=false test:e2e --project=webgl tests/e2e/pishach.spec.ts   # with a throwaway config on a free port if 4173 is busy
```

## Out of scope
The Director's spawn rules (the orchestrator wires `spawnPack` + `PISHACH_ZONES`), the mashaal (Night 4, P17), death sequences (P14.8), hiding (P14.7), the Chudail, the Listeners (another worker), any shared file listed under Not.

## Docs notes
_(for the orchestrator: what to put in ARCHITECTURE §15 and GDD §8.2 as built; draw counts; sounds and their credits)_

**ARCHITECTURE §15, the Pishach (P14.4)**
- `game/ai/pishach/`: `kind.ts` (one registry per runtime in the kind's closure; a spawn joins `spawnPack`'s pack, else the nearest pack with room within 20 m, else starts one), `pack.ts` (the coordinator, pure: packs with an alpha, pooled knowledge, the player's scent trail pushed at `AI_TUNING.scent.hz`, ring slots by bearing with hysteresis: front hold / wide flanks / rear, the ring tightening 9 → 4 m over 20 s and loosening 2.5 m after each strike, slots pushed out of diya circles; one striker at a time from > 70° off the player's facing, cooldown 4–7 s, a lone member strikes in view after 6 s; the focus beam's one victim, nearest in the focus cone with a clear line, 3 s freeze then 2 s immunity; a bounded freeze log), `ring.ts`, `light.ts` (beam cone), `brain.ts` (HFSM prowl / hunt{encircle, strike, regroup} / freeze / flee / retreat; `speedScale` 0.8 while lit; flee fire via `world.warded`; salt via the runtime's locomotion), `spawnPack(runtime, at, rand, count?)` for the Director, `PISHACH_ZONES` + `PISHACH_FROM_NIGHT = 2` in `content/creatures/pishach.ts`.
- The body: procedural, no model file. `body-geometry.ts` builds one skinned `BufferGeometry` once per session (3,279 vertices, 6,028 triangles, 18 bones; bind pose standing tall facing −Z with identity bone rotations), `body-material.ts` one TSL `MeshStandardNodeMaterial` (vertex colours, Lagarde wetness like the Chudail's, emissive eyeshine strongest facing the camera), `body-animator.ts` (stride + two-bone IK reused from `body/`, postures for stand / lope / crawl / screech / lunge / freeze, head look with limits, wrong-motion twitches; the freeze is `wrongness ≥ 0.9` with no speed, which only the beam's freeze sets: arms up shielding the face, head turned away, 17 Hz tremble, feet held). `PishachBodyShared` = geometry + material + bind (+ optional bus); a body owns only its bones and skeleton (disposed on unmount), never `shared`. `PISHACH_BODY_TUNING` holds every number.
- Draws: **1 per member in the main pass**, plus its shadow passes on `RENDER_LAYERS.detail` only (on High at night, the torch and 2 near cascades). Measured at Kaal Ghat 22:00, High, torch on, a pack of 5 in view: **+20 draws, +120,560 triangles** on both renderers (= 20 body draws: 5 main + 15 shadow); frame time unchanged at 16.67 ms (vsync; p95 17.5–17.8 ms); **no hitch** at first appearance (`__DS__.hitches()` empty after the spawn: the warm-up's stand-in builds the programs); 0 console errors.
- Voice: `voice.ts` (pure) driven by each body: the screech when its action turns to `scream`, a snarl at a lunge and every 6–14 s while the player is within 9 m (none while frozen), the hit on its own `player:wounded` / `creature:caught`; `sound:requested` from the head (`PISHACH_SOUNDS`). Needs the bus (Blocker 2). The first request loads each sound; preload the five with the bank for an instant first screech if wanted.
- Debug: `__DS__.pishach.packs()`, `__DS__.pishach.freezes()`, `__DS__.pishachBodies()` (animator stats).
- E2E `tests/e2e/pishach.spec.ts` waits up to 180 s for the world to load locally: under other sessions' GPU load the world took 63–65 s (default spawn too), past `startGame`'s 60 s.

**GDD §8.2 as built**
Packs of 3–5 with one alpha, abroad 20:00–04:30 from Night 2 in `PISHACH_ZONES` (Kaal Ghat, three riverbank stretches, the PHC morgue, two low-forest zones down the river). Poor sight (60°, 10 m; 14 m on a lit player), excellent hearing (×1.5), scent: the player's last 30 s of path. They follow the trail, then ring the player: the alpha holds the front and screeches every 5–8 s (1.4 s) to draw the light, two flank wide, one or two close from behind, the ring tightening from 9 m to 4 m over 20 s. One strikes at a time, only from outside the player's view, then runs back out (hit-and-run). The first blow wounds (a limp for 60 s), a second while wounded kills. The focus beam freezes the one it holds for 3 s (one at a time; that one can't be refrozen for 2 s after); a diya's fire makes them flee 9 m out of its circle; salt stops them; ordinary light slows them by 20 %. Look: gaunt, dark ash-grey (cool grey under the warm torch reads tan-grey at 3 m; any surface blows out at 1.5 m in the torch), crouched low with a hunched back, ribs and spine standing out, soot-black hands and feet, long arms that become front legs at a run, a jutting skull with an underbite of teeth, eyes that throw the torch back.

**Sounds and credits** (all CC0, OpenGameArt; in `assets/manifest.json`, so `public/credits.json` picks them up on the next full build)
- `sfx/pishach-screech-01`: `scream_01.ogg` from "80 CC0 creature SFX" by rubberduck (https://opengameart.org/content/80-cc0-creature-sfx); voiced (the author made the pack with his mouth, then filtered it).
- `sfx/pishach-snarl-01..03`: three snarls cut at the silences (0–1.35 s, 3.15–4.35 s, 6.55–7.95 s) from `monster-snarl-attack.ogg`, "Monster snarls" by Darsycho (https://opengameart.org/content/monster-snarls).
- `sfx/pishach-hit-01`: `bfh1_hit_02.ogg` from "75 CC0 breaking / falling / hit sfx" by rubberduck (https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx), the dullest, most body-like thud of the set. qubodup's CC0 flesh "Impact" would fit better, but it ships as .7z, which the pipeline doesn't unpack. Kenney's impact-pack URL in the manifest now redirects to an HTML page (403 for zips), so new Kenney entries won't fetch.

## Blockers
1. **`CREATURES_TUNING.lod.maxNear` is 2** (`src/content/tuning/creatures.ts`, not mine): at most two creatures are *near* at once, so a pack of 5 keeps 3 members *far* (no body, no perception, walking the road graph at 1.3 m/s) and the pack can't encircle. Needed: `maxNear: 6` (a pack of 5 + the Chudail). Also the runtime's `lod.engaged` (`state === 'chase' | 'search'`) doesn't know the Pishach's hunting leaves (`encircle`, `strike`, `regroup`). I verify s5/s6 with that one number changed locally (uncommitted, reverted); the spec needs it in the tree to pass. Confirmed in s5: with `maxNear: 2` the spec fails (the beam's target is a far member: `__DS__.pishach.freezes()` stays empty); with 6 it passes on both renderers.
2. **The Pishach's voice and wet skin need one line in `Creatures.tsx`** (not mine). `CreatureWorld` can't emit events, so the body plays the sounds: `createPishachBodyShared(deps?)` now takes `{ wetness?, events? }` (both optional; without them the skin uses a constant wetness and the Pishach is silent). Wire it as `pishach: createPishachBodyShared({ wetness: weather.uniforms.wetness, events })` and add `events` to that effect's deps (`[weather, events]`). Verified locally with exactly that change (uncommitted, reverted): the screech, snarls and both hits play (`state().oneshots`), 0 console errors.
3. **Regenerate the asset registry and credits** (generated, not mine): s4 adds five `sfx/pishach-*` entries (manifest, lock and `.webm`s committed), but the worktree has no build cache, so `pnpm assets:build --only …` built the files and left `src/generated/assets.ts` and `public/credits.json` unchanged. Run `pnpm assets:build` in the main checkout after merging (the five are cache misses, the rest hits) to add them; until then `sound:requested` for them can't load.

## Resume Log
- 2026-11-12 created by orchestrator
- 2026-11-12T18:05:00+05:30 s1 done: `pishach/ring.ts` (bearings, ring radius, cyclic slot assignment with hysteresis), `light.ts` (beam cone), `pack.ts` (registry: packs/alpha, pooled knowledge, scent trail, ring slots pushed out of wards, one striker out of view with cooldown, the beam's one victim with immunity, `prowlAim`, `spawnPack`), tuning in `content/creatures/pishach.ts` + `PISHACH_ZONES`; verified: `vitest run src/game/ai/pishach` → 29 passed, `pnpm typecheck` → clean
- 2026-11-12T18:25:00+05:30 s2 done: `pishach/brain.ts` HFSM prowl / hunt{encircle, strike, regroup} / freeze / flee / retreat over the pack registry (beam freeze via `world.stun` one at a time with immunity, light slows via `speedScale`, flee fire out of `warded`, hit-and-run with `hitPlayer`); `kind.ts` keeps the registry in its closure and joins each spawn (`spawnPack`'s pack, else the nearest), `__DS__.pishach.packs()`; verified: `vitest run src/game/ai/pishach` → 40 passed, `pnpm check` → 1703 tests passed, typecheck/lint/layers clean
- 2026-11-13T00:05:00+05:30 resumed (second worker, after a usage limit): s1/s2 verified (commits 0afcc20, d9b0554; `vitest run src/game/ai/pishach` → 40 passed); continuing at s3
- 2026-11-13T00:50:00+05:30 s3 done: procedural body, one skinned mesh (`body-geometry.ts`: ~3k verts, 18 bones, ribs/spine/shoulder blades/knobbed joints/jutting skull, jaw and teeth, eyes), TSL skin that wets like the Chudail's plus eyeshine (`body-material.ts`), procedural animator (`body-animator.ts`: crouched lope, all-fours lateral-sequence crawl, screech, lunge, freeze shielding the face and trembling; stride + IK reused from `body/`), `PishachBody` 1 draw per member, never disposes `shared`; `createPishachBodyShared(deps?)` takes an optional `wetness` (Creatures.tsx still calls it bare: constant wetness until wired); `PISHACH_BODY_TUNING` in content; verified: `pnpm check` → 1717 passed, lint/layers/typecheck clean; poses checked in a throwaway viewer and in-game on WebGPU and WebGL (0 console errors, no hitch at first appearance)
- 2026-11-13T12:40:00+05:30 s4 done: five CC0 recordings through the pipeline (`sfx/pishach-screech-01` rubberduck's voiced scream_01; `sfx/pishach-snarl-01..03` cut from Darsycho's monster-snarl-attack at its silences; `sfx/pishach-hit-01` rubberduck's bfh1_hit_02), manifest + fetch.lock + webm; `voice.ts` (pure: screech on `scream`, snarl on `reach` and every 6–14 s while the player is within 9 m, none frozen, the hit on its own `player:wounded`/`creature:caught`), driven by `PishachBody` when `shared.events` is given; `PISHACH_SOUNDS` in content; verified: `pnpm check` → 1722 passed; in-game with Creatures.tsx wired locally (uncommitted): all five play, the pack wounds at 6 s and kills at 12 s, 0 errors. Blockers 2–3 updated (wiring line, registry regen)
- 2026-11-13T13:05:00+05:30 s5 done: `tests/e2e/pishach.spec.ts` (state-only, `test.slow`, own load wait: the world took 63–65 s to load here under other sessions' GPU load, past `startGame`'s 60 s): 5 × `__DS__.spawn('pishach')` at Kaal Ghat 22:00 with the Director locked → one pack encircles (≥ 3 ringed, bearings spread ≥ 180°, within the ring) → the others debug-stunned, the torch on and the focus beam held on the nearest → frozen by the beam (`__DS__.pishach.freezes()`, new bounded log in the registry) for 3 s of sim time at speed 0, and only it → a blow wounds (`state().wound.wounded`) → a second kills (`flow: dead`); verified (local `maxNear: 6`): webgl ✓ 1.3 min incl. load (scenario ~20 s), webgpu ✓ 30.3 s, `--workers=1`, private port 4196; `pnpm check` → 1722 passed
- 2026-11-13T13:30:00+05:30 s6 done: runtime check on port 5186 (local `maxNear: 6`), Kaal Ghat 22:00, High, torch on: a pack of 5 in view costs +20 draws / +120,560 tris (5 main + 15 detail-layer shadow body draws) on WebGPU (148 → 168) and WebGL (143 → 163); frame 16.67 ms (vsync) before and after, p95 17.5–17.8 ms; no hitch at first appearance; 0 console errors; screenshots: the pack crouched in the torch, one frozen in the focus beam (arms up, head turned, jaw agape) on both renderers
- 2026-11-13T13:35:00+05:30 s7 done: `pnpm check` → 1722 passed (lint's 1 warning + 1 info are in files I don't own); Docs notes filled; status done. Open for the orchestrator: Blockers 1–3 (maxNear 6; the `Creatures.tsx` line for the voice and wet skin; regenerate the registry and credits)

