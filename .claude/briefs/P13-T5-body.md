---
id: P13-T5-body
task: P13.5 (body, procedural animation, backward feet; the steering itself is P13-T4's)
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-acce8ac77efdd0188"
created: 2026-11-09
---

# Brief: the Chudail's body: a CC0 rigged woman made wrong, procedural animation with planted feet, backward feet, a showcase level

## Goal
The Chudail (GDD §8.1, §2's tone) is a woman in a dirty white sari, long black hair hanging over her face, too thin, moving *almost* right, and her feet point **backwards** (her tell: her prints point opposite to her travel). Build her **body**: a rigged CC0 base through the asset pipeline, dressed and made wrong, driven by **procedural animation**: feet planted on the ground with two-bone IK (no foot sliding at walk speed), hips and spine following the stride, limp arms, a head that looks at a target within limits, an all-fours **crawl** gait for her 7.2 m/s bursts, and jerky "wrong" motion layers (stutters, twitches, a head that snaps). Feet are rotated 180° at the ankle at runtime. Show it in a new showcase level `?level=creature`, where she walks a loop path at every speed (using P13-T4's `engine/ai/steering`), for screenshots, frame sequences and an E2E foot-sliding check. The creature systems (brain, perception, spawning) are the orchestrator's: you deliver the body component and its animation system against the contract below.

## Read first
- `CLAUDE.md` (architecture rules, DoD: both renderers, TSL only, no allocations per frame, dispose), `docs/CONVENTIONS.md`
- `docs/GDD.md` §2 (tone), §8.1 (the Chudail: speeds 5.8 upright, 7.2 on all fours for ≤ 4 s; peeks from behind trees; backward footprints), §6.3 (night, rain: wet cloth)
- `docs/ASSETS.md` (sources: Quaternius CC0; the manifest; §5 budgets: creature ≤ 25k tris, ≤ 60 bones, 2K texture set), `docs/adr/0012-asset-pipeline-implementation.md`
- `docs/ARCHITECTURE.md` §6 (Scheduler phases; `ctx.alpha`), §9 (materials: TSL; render layers; shadows and draw counts: PRD §6.1 counts shadow maps too), §10.6 (test/showcase levels), §15 (AI), §18 (runtime assets: `useModel`, the cache)
- `src/engine/ai/steering.ts` (P13-T4: `Mover`, `stepMover`, `SpeedMode`; merged before you start)
- `scripts/assets/` (`schema.ts`: sources `quaternius`/`url` take a `url`; `fetch.ts`, `build-model.ts`: skinned models can't have LOD chains, so use a single-LOD preset; it reports bones), `scripts/blender/` (generators run headless by `run.sh`: `props.py` as the pattern), `assets/manifest.json`
- `src/game/level/LevelScene.tsx`, `src/game/level/levels.ts`, `src/content/levels/kit.ts` + `src/game/level/KitShowcase.tsx` (a showcase level to copy), `src/content/schemas/level.schema.ts` (`showcase`)
- `src/game/assets/useAsset.ts` (`useModel`), `src/game/world/prop-materials.ts` (how GLB materials become node materials here)

## Source asset (decided by the orchestrator)
Quaternius's packs are CC0 but downloadable only from itch.io (not scriptable). Public GitHub repos mirror the glTF files with real data; fetch from a mirror's raw URL, pinned by the fetch lock's sha256, `source: "quaternius"`, `license: "CC0"`, `author: "Quaternius"`, `sourceUrl` the official pack page, and say in `notes` which mirror it came from:
- Modular Character Outfits – Fantasy (https://quaternius.com/packs/modularcharacteroutfitsfantasy.html): `Female_Peasant.gltf` + `.bin` + `T_Peasant_*.png`, mirrored at `https://raw.githubusercontent.com/kirbycope/godot-npc-village/HEAD/assets/quaternius/characters/` (a long dress: the base for the sari).
- Universal Base Characters (https://quaternius.com/packs/universalbasecharacters.html): `Regular_Female_OnlyHead.gltf` + `.bin` + `T_Regular_Female_*.png` in the same repo under `assets/quaternius/heads/` and `characters/`; or `Superhero_Female_FullBody.gltf` + `.bin` at `https://raw.githubusercontent.com/ryanfitzpatrickio/threejs-playground/HEAD/assets-source/universal-base-characters/gltf/` if a full body works better.
Check the files are real (not Git LFS pointers), the rig (bone count ≤ 60 after pruning fingers/twist bones if needed), and the triangle count. A glTF is several files: if the fetcher only takes one URL per entry, add multi-file support (`urls`) to the fetcher with a test, or compose the parts in a **Blender generator** that takes the fetched files as inputs and writes one GLB (recolour the dress to an off-white sari with a pallu over one shoulder if you can, add long hair cards skinned to the head/neck/upper spine that hang over the face, make the limbs a little too long and thin). Keep the source and the steps reproducible (`pnpm assets:fetch`, `pnpm assets:build`).

## Files owned (ONLY these may be created or modified)
- `src/game/ai/body/**` (new: the body component, its animation system, IK, gaits, wrong-motion layers, materials) with unit tests for the pure parts (IK solve, stride planner, foot-lock)
- `src/content/creatures/chudail-body.ts` (new: every body/animation number)
- `src/content/levels/creature.ts` (new), `src/content/levels/levels.ts` (register it), `src/content/schemas/level.schema.ts` (add `'creature'` to `showcase`), `src/game/level/levels.ts` (if registration needs it), `src/game/level/LevelScene.tsx` (mount the showcase only), `src/game/level/CreatureShowcase.tsx` (new)
- `assets/manifest.json`, `assets/fetch.lock.json`, `public/assets/models/creatures/**`, `src/generated/assets.ts`, `public/credits.json` (generated by the asset scripts), `scripts/blender/chudail.py` (new, if you compose in Blender), `scripts/assets/**` (only for multi-file fetch support, with tests)
- `tests/e2e/creature-body.spec.ts` (new)
- `.claude/briefs/P13-T5-body.md` (this file)

Not: `package.json`, `PROGRESS.md`, `docs/**`, `src/game/GameRoot.tsx`, `src/game/events.ts`, `src/game/ai/*.ts` outside `body/` (the orchestrator is writing the creature core there at the same time), `src/engine/**` (you may *use* engine modules; if one needs a change, write it under Blockers).

## Interfaces / contracts to honor
```ts
// src/game/ai/body/body-pose.ts: what the creature runtime writes each frame and the body reads.
export type CreatureGait = 'upright' | 'crawl';
export type CreatureAction = 'none' | 'peek' | 'scream' | 'reach' | 'search';
export type CreatureBodyPose = {
  /** Root on the ground (feet level), world, already interpolated for this frame. */
  x: number; y: number; z: number;
  /** Facing (travel direction for a walk; the body's own yaw when turning in place). */
  yawRad: number;
  /** Ground speed m/s (drives stride length and cadence). */
  speedMps: number;
  gait: CreatureGait;
  /** Head target (the player's eye), or null to look ahead. */
  lookAt: { x: number; y: number; z: number } | null;
  action: CreatureAction;
  /** 0–1: how strong the wrong-motion layers are (the brain raises it when stalking or chasing). */
  wrongness: number;
  visible: boolean;
};
export function createBodyPose(): CreatureBodyPose;

/** Ground height under (x, z), or null (the body then keeps the root's y). The runtime passes a navmesh/terrain query. */
export type GroundProbe = (x: number, z: number) => number | null;

// src/game/ai/body/ChudailBody.tsx
export function ChudailBody(props: { readonly pose: CreatureBodyPose; readonly ground: GroundProbe; readonly debugId?: string }): ReactElement | null;
```
- The animation runs in a **Scheduler system** registered by the component (`update` phase, after the creature runtime's movement: order 40 or so), not `useFrame`. No allocations per frame; module-scope scratch.
- **Foot lock:** a foot in stance stays at its world plant point until its swing starts; the plant point is predicted from the root's velocity (stride length and cadence from speed, from the tuning). Expose stats for tests: max world drift of a planted foot over the last N seconds (`plantedDriftM`).
- **Backward feet:** at the ankle, the foot bone turned 180° about the leg's long axis at runtime (configurable flag in the tuning so screenshots can compare), toes pointing behind her while she walks forward.
- **Crawl:** hands become the front feet (arm IK to planted hand points), spine pitched forward, head up and looking ahead; transitions upright ↔ crawl blend over ~0.3 s.
- **Head look-at:** yaw/pitch limits; a "wrong" head may overshoot to an unnatural angle when `wrongness` is high (that's the point), with a snap rather than a smooth turn.
- **Wrong-motion layers** (seeded, frame-rate independent): stutter (hold the pose a few frames, then snap to the current one), twitch (a joint offset that snaps in and decays), irregular cadence.
- **Draw calls:** at most 2 meshes in the main pass (body + hair, or one if merged). She casts the torch's and lamps' shadows; the sun's cascades only on Medium+ (WebGL Low's margin at the dhaba is 7 draws: count what she adds: say the number in the Resume Log). Materials are TSL/node materials (GLB `MeshStandardMaterial` converts; anything custom is a node material): pale skin, damp off-white cloth that darkens and sheens when wet (read the world's wetness uniform if available, else a constant), black hair.
- Debug: `__DS__.creatureBody` in the showcase: `{ stats(), mode(speedMode | 'crawl'), lookAt([x,y,z] | null), wrongness(v), backward(on), freeze(on) }`; `state().creatureBody`.

## Steps
- [x] s1. Asset: fetch and check the CC0 files (real data, rig, bones, tris); compose the GLB (Blender generator or the pipeline alone); add the manifest entry (`category: "creatures"`, single-LOD preset, a preload group the showcase and later the world use); `pnpm assets:validate`, `pnpm assets:fetch`, `pnpm assets:build` (second runs are no-ops); record tris, bones, bytes.
- [x] s2. Pure parts with unit tests: two-bone IK (reaches a reachable target exactly, clamps an unreachable one, respects the pole), the stride planner and foot lock (planted feet don't move; plants alternate; cadence follows speed), the head look-at limits, the wrong-motion layer's determinism.
- [x] s3. `ChudailBody` + the animation system: skinned model from `useModel`, the pose → bones each frame (root alignment to the ground's slope under the feet, hips bob, spine lean with speed, limp arms with a little swing), IK feet on `GroundProbe`, backward feet, crawl, look-at, wrong layers; dispose on unmount (the cache's refs).
- [x] s4. The showcase level `?level=creature`: flat ground (and a slope or a step to show IK), night lighting, the player spawned watching; a loop path walked by a `Mover` (P13-T4's `stepMover`) cycling creep → walk → run → sprint → crawl; `__DS__.creatureBody`.
- [x] s5. E2E `tests/e2e/creature-body.spec.ts` (state-only, CI-capable): the level loads with no console errors, she moves around the loop, `plantedDriftM` < 0.02 m at walk speed (and a looser bound at run), the crawl gait engages, the feet's forward axis points against the travel direction when `backward` is on.
- [x] s6. Runtime check on your own dev-server port (`pnpm dev --port 5183`; the Playwright MCP browser is shared: use a private headless Playwright script for screenshots): screenshots on WebGPU and `?renderer=webgl` (walk, crawl, a close-up of the backward feet, the head turned at the camera), a short frame sequence (8–12 frames) of the walk to check for sliding; draw calls and frame time with her on screen (`__DS__.perf()`), in the Resume Log.
- [x] s7. `pnpm check` green (**`pnpm check`**, not bare `tsc`), commit per step (`feat(ai): … [P13.5/sN]`; assets `build(assets): … [P13.5/s1]`), write **Docs notes** (ASSETS credits and budgets, ARCHITECTURE §15 body/animation, GDD §8.1 as built) and set the status done.

## Acceptance criteria
- [x] A CC0, credited, reproducible asset within the creature budget (≤ 25k tris, ≤ 60 bones, 2K textures).
- [x] Walk, run, sprint and crawl with planted feet (`plantedDriftM` < 2 cm at walk), backward feet, head look-at, wrong-motion layers; on both renderers (screenshots).
- [x] ≤ 2 main-pass draws; the shadow draws counted and stated; no per-frame allocation in the animation system.
- [x] Unit tests and `tests/e2e/creature-body.spec.ts` pass; `pnpm check` passes; no console errors.

## Verification commands
```bash
pnpm check
pnpm test -- body ik stride
pnpm assets:validate && pnpm assets:fetch && pnpm assets:build
pnpm --config.verify-deps-before-run=false exec playwright test tests/e2e/creature-body.spec.ts --project=webgl
```

## Out of scope
- The brain, perception, spawning, navmesh paths, footprints (P13.8), sounds, the catch sequence: the orchestrator's.
- Changing engine modules (ask under Blockers), docs and PROGRESS.

## Blockers
_(none)_

## Docs notes
For the orchestrator to fold into the docs (workers don't edit `docs/**`).

**ASSETS.md**
- §2 "Used so far", a **Creatures (P13.5)** line: `mdl/chudail-01`, Quaternius's **Universal Base Characters** (CC0, https://quaternius.com/packs/universalbasecharacters.html), `Superhero_Female_FullBody` (glTF + .bin + the dark-skin albedo), fetched from the public mirror `ryanfitzpatrickio/threejs-playground` pinned at commit `bec6cda` (raw URLs in the manifest; sha256 in the lock), `source: quaternius`, `license: CC0`, credited in `public/credits.json`. The brief's first pick, the mirror's `Female_Peasant`, is a corset, trousers and boots (no dress) and has no head, so the full body was used. Composed by `scripts/blender/chudail.py`: the rig pruned to **23 bones** (fingers and leaf bones folded into the hands and balls), her rest pose made wrong (×1.05 tall: 1.86 m, arms ×1.13 long and ×0.8 thin, torso ×0.88, neck +4 cm), skin baked pale into vertex colours from the albedo's luminance, a dirty off-white sari (blouse painted on the body, a pleated skirt with a torn, mud-stained hem and a faded red border, a pallu over the left shoulder down the back) and 150 black ribbon strands of hair over her face and down her back. **18,558 tris** (Body 13,580 + Drape 4,978), **198 KB**, **no textures** (COLOR_0 + a `_SHARE` cloth-share attribute), 2 materials; within §5's creature budget (25k, 60 bones, 2K set). Group `world-core`, preset `prop`, category `creatures`.
- §3 manifest fields: `urls` (several plain downloads instead of `url`, each kept by file name; not with `url`; only for kenney/quaternius/url) and `script` on a **downloaded model** (a composer: the downloads land in `assets-src/<id>/in/`, the script runs with `--in <dir>` and writes `<name>.glb` beside it). A composed entry is keyed by its downloads' request, the script's hash, its args and the Blender version (like a generator); the lock records the inputs and the glb; without Blender a source composed earlier still builds. `requestKey` adds `urls` only when set (no existing key changed). Tests in `fetch.test.ts`/`schema.test.ts`.
- §4/§1 note: Blender's glTF exporter drops COLOR_0's alpha (VEC3), hence `_SHARE` as its own attribute; the build quantizes it to a normalized u16 scalar, a format WebGPU has no single-component vertex format for (three r186 "Vertex format not supported yet"): `ChudailBody` decodes it to float once on the cached geometry.

**ARCHITECTURE.md §15** (a "Body, as built (P13.5)" bullet; `game/ai/body/`):
- Contract `body-pose.ts`: `CreatureBodyPose` (root at the feet, yaw, speed, gait, lookAt, action, wrongness, visible), `createBodyPose()`, `GroundProbe`. `ChudailBody({ pose, ground, debugId?, wetness?, port? })`: `wetness` is the weather's uniform (the tuning's 0.35 without it); `port` receives the `BodyAnimator` (stats, `options.backward`, `options.frozen`). Renders nothing until `mdl/chudail-01` loads (a `useModel` ref while mounted); its own skinned clone (`clone-skinned.ts`: three's `SkeletonUtils` imports bare `three`, ADR-0008); materials disposed, skeletons disposed on unmount.
- System `ai.body.anim:<id>`, update phase, order 40 (after the runtime's locomotion at −1). Allocation-free per frame (module scratch, indexed loops); 0.09 ms in the showcase.
- Pure parts, unit-tested: `ik.ts` (two-bone, pole direction, clamp at `reachShare` 0.97), `stride.ts` (one cycle phase, per-limb offsets, foot lock: a planted limb's target is its plant point until its swing opens; landings predicted from the root's velocity, home + v × (swing left + half a stance), capped at `maxLeadM`; standing still the cycle runs only to re-step a foot > `restepM` from home; `gaitAt` interpolates the gait table), `look.ts` (yaw/pitch to the target, limits widening from wrongness 0.6 to the wrong limits at 1, smooth exponential follow vs hold-then-snap), `wrong-motion.ts` (stutter holds, twitches on upper-body joints, per-cycle cadence jitter; seeded, scheduled on the sim clock, frame-rate independent), `drift.ts` (`plantedDriftM`: max drift of any planted joint over 4 s).
- `body-animator.ts` per frame: rest pose → root at the pose (yaw + 180°: the model faces +Z) → hips crouched (more with speed; on all fours more) and swaying, pelvis + spine pitched forward (lean with speed; 105° on all fours, 40 % pelvis / 60 % spine) → **hips as low as the planted limbs need** (instantly; rising back at 0.9 m/s; a limb out of reach sideways adds nothing) → legs IK to the stride's targets (knees forward), feet set flat and **turned 180° about the vertical at the ankle** when `backwardFeet` → arms: limp, hanging, swinging against the legs, IK to the hands' plants on all fours (elbows out and back), hands homed under the posed shoulders → neck/head turn (35 % / 65 %) to the look target, +100° up on all fours → actions (reach, scream, peek, search) blended over 0.25 s → twitch. A stutter or `frozen` skips the posing (the planners keep running, so it snaps to now). Upright ↔ crawl blends over 0.3 s; gait tables per mode in the tuning (stance excursion kept within the 0.92 m legs).
- Materials (`body-materials.ts`): two `MeshStandardNodeMaterial`s over COLOR_0, roughness and Lagarde-style wetting by the per-vertex cloth share (skin 0.12 porosity, cloth 0.85 and a dull film), `skin` front faces, `drape` both sides.
- Draws: 2 in the main pass; both meshes cast and receive shadows on `RENDER_LAYERS.detail`: the torch's shadow and shadowed lamps (+2 each when she's in them), the sun's near cascades on Medium+ (+2 per cascade), none from the sun on Low; a fixed bounding sphere (0.9 m up, r 1.6 m) since her poses leave the bind pose's bounds.
- Tuning: `content/creatures/chudail-body.ts` (`CHUDAIL_BODY_TUNING`).
- §10.6: `showcase: 'creature'` (`?level=creature`, `content/levels/creature.ts`, `game/level/CreatureShowcase.tsx`): a night yard, hills under the far straight and a 15 cm step on the near one; a `Mover` with `CHUDAIL_TUNING.mover` walks a rounded-rectangle loop (12 corners, restarted from where she is after each lap) cycling creep 10 s → walk 12 s → run 8 s → sprint 6 s → crawl 6 s (sprint speed on all fours); ground by ray casts (WORLD_STATIC); she looks at the player's eye. Debug: `__DS__.creatureBody.{stats(), mode(m|null), lookAt([x,y,z]|'player'|null), wrongness(v|null), backward(on), freeze(on)}`, `__DS__.state().creatureBody`. E2E `tests/e2e/creature-body.spec.ts`.

**GDD.md §8.1** (as built, P13.5): she stands 1.86 m, too thin, arms too long, in a dirty off-white sari with a torn, mud-stained hem and a faded red border, the pallu over her left shoulder; long black hair hangs over her face to her chest and down her back. She walks with her feet planted, slightly crouched, hips swaying, arms limp; she runs low and leaning; her 7.2 m/s bursts are an all-fours scuttle, hips high and head down, the head bent back up to watch you. Her feet point backwards (toes behind her as she walks). The wronger she is (stalking, hunting), the more she stutters (freezes for a beat, then is suddenly further on), twitches, breaks her cadence, and the further her head turns: past natural limits, snapping round instead of turning. Wet cloth darkens and sheens in the rain.

**Open items (for the orchestrator)**
- Swap `Creatures.tsx`'s `PlaceholderBody` for `<ChudailBody pose={…} ground={…} wetness={weather.uniforms.wetness} debugId={sim.id} />`: the runtime's `CreatureSim` has `gait`, `action`, `wrongness`, `lookAt` + `looking` but no `CreatureBodyPose`; build one per sim (copy mover x/y/z/yaw/speed, `lookAt` when `looking`, `visible = lod === 'near'`) in a system before order 40, and pass a ground probe (the runtime already snaps `mover.y`; `() => null` keeps the root's y).
- The model compiles its two pipelines the first time she's seen (a hitch when she first spawns in the world): add her to the world's warm-up/precompile group when the runtime mounts bodies.
- Hair is ribbon strands (a bit blocky at the crown up close); the skirt follows the thighs (hips share 0.3) and the legs can poke through it in a wide stride; the crawl is a low, frantic scuttle (arms 0.58 m long): tune with the owner's eye.
- `CreatureAction`s are blended but untested in the brain's real use (peek lean, scream, reach, search).

## Resume Log
- 2026-11-09T19:00 created by orchestrator (spawn after P13-T1 and P13-T4 are merged)
- 2026-11-11T15:30 s1 done: `mdl/chudail-01` from Quaternius's Superhero_Female_FullBody (Universal Base Characters, CC0; the mirror's Female_Peasant is trousers and boots, not a dress) via multi-file `urls` + a composing `script` (new in scripts/assets, tested) and `scripts/blender/chudail.py` (23 bones, long thin arms, long neck, ×1.05, pale vertex-colour skin, sari skirt/blouse/pallu, ribbon hair; cloth share in `_SHARE`); 18,558 tris (Body 13,580 + Drape 4,978), 23 bones, 198,300 B, no textures, 2 materials; verified: assets:validate ✓, assets:fetch ×2 (2nd: 124 up to date), assets:build ×2 (2nd: 0 built), generator byte-identical twice, pnpm check ✓ (1582 tests)
- 2026-11-11T17:45 s2 done: `game/ai/body/` body-pose (contract), ik (two-bone, pole, clamp), stride (cycle, foot lock, predicted landing, standing re-step, gaitAt), look (angles, limits widening with wrongness, smooth follow vs hold-and-snap), wrong-motion (seeded stutter/twitch/cadence on the sim clock), drift (planted-joint drift ring); all numbers in `content/creatures/chudail-body.ts`; verified: vitest src/game/ai/body → 25 passed; pnpm check ✓ (1607 tests)
- 2026-11-11T18:20 s3 done: `ChudailBody` (useModel + own skinned clone, TSL skin/drape materials wetting by `_share`, detail layer, fixed bounds, system `ai.body.anim:<id>` update/40) and `body-animator` (stride → leg IK, reach-driven hip drop, lean/crawl pitch, limp swinging arms, crawl arm IK, head look-at with snap, actions, twitch, stutter hold, drift + foot-facing stats); verified: pnpm check ✓ (runtime check with the showcase in s4/s6)
- 2026-11-11T21:10 s4 done: `?level=creature` (content/levels/creature.ts: yard, hills under the far straight, a 15 cm step, night light; CREATURE_SHOWCASE loop + cycle) and `CreatureShowcase` (Mover + CHUDAIL_TUNING.mover round a rounded-rectangle loop, ray-cast ground probe, looks at the player, `__DS__.creatureBody` + `state().creatureBody`); fixes found running it: `_share` decoded to float (WebGPU has no unorm16x1), hands homed under the posed shoulders, steeper crawl (105°), out-of-reach limbs don't crush the hips, skirt hips share 0.3 (asset rebuilt, same 18,558 tris); verified: probe on WebGPU: planted drift walk/run/sprint/crawl 0.0000 m (max over 90 frames), footForward −1/−1, no console errors; pnpm check ✓
- 2026-11-11T21:40 s5 done: `tests/e2e/creature-body.spec.ts` (state only, sim-time waits, drawing off on CI): ready, walks ≥ 1.5 m and steps, walk drift < 2 cm, toes against travel (< −0.9) and ahead with the flag off (> 0.9), run drift < 5 cm, crawl blends to 1 and the hands step; verified (throwaway config on :4183): webgl ✓ 17.2 s, webgpu ✓ 16.8 s, CI=1 webgl (SwiftShader) ✓ 18.5 s; pnpm check ✓
- 2026-11-12T09:30 s6 done: dev server :5183 (scratch Vite config), private headless scripts (scratchpad/p135: probe.mjs, shots2.mjs, draws.mjs); screenshots walk, run, crawl, feet (backward) + feet-forward (flag off), head turned at the camera (wrongness 1), and a 10-frame walk sequence, on WebGPU and WebGL (scratchpad/p135/shots/p13.5-*-{webgpu,webgl}.png), no console errors on either; planted drift (max over 90 consecutive frames per gait, WebGPU) walk 0.0000, run 0.0000, sprint 0.0000, crawl 0.0000 m, footForward −1/−1 (backward) and +1 with the flag off; draws: her two meshes are 2 main-pass draws (facing her vs away, same spot: WebGL Low +3 draws / +18.6k tris = both meshes once + 1 other batch in view; WebGL Medium +6 / +37.1k = both meshes twice: main + the moon's shadow, which sees the `detail` layer on Medium+); the torch's shadow (every layer) adds her 2 when it's on and she's in its frustum, a shadowed lamp 2, each sun near cascade 2 on Medium+, the sun nothing on Low; so at the dhaba on WebGL Low she adds 2 (4 in the torch's shadow), inside its 7-draw margin; frame 16.6–16.9 ms (vsync 60) with her on screen on both backends, `ai.body.anim:showcase` 0.09 ms (the ?debug overlay)
- 2026-11-12T09:50 s7 done: hot-path loops made indexed; Docs notes written; acceptance met; verified: pnpm check ✓ (185 files, 1607 tests), WebGL re-check drift walk/run/sprint/crawl 0.0000 m; status done
