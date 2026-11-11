---
id: P13-T8-footprints
task: P13.8
status: in_progress     # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"          # parallel mode: the worktree branch, filled in by the orchestrator once known
created: 2026-11-11
---

# Brief: the Chudail's backward footprints: decals in mud and wet ground, fading, capped

## Goal
The Chudail's tell (GDD §8.1): her prints point **opposite** to her travel. Reading them right tells you where she went. Leave **footprint decals** along her path wherever the ground takes a print (mud, wet forest floor and grass, wet gravel; not dry ground, asphalt or stone floors), each a bare foot with its toes pointing **behind** her direction of travel, alternating left and right, pressed into the ground's slope, darker and glossier than the ground (wet), fading over a few minutes, with a **hard cap** on how many exist at once (by quality tier). One draw call for all of them, none when there are none.

## Read first
- `CLAUDE.md` (TSL only, both renderers, no per-frame allocation, dispose), `docs/CONVENTIONS.md`
- `docs/GDD.md` §8.1 (the tell), §6.3 (rain, wetness)
- `docs/ARCHITECTURE.md` §9.1 (materials: TSL node materials; `wetMaterial`), §9.2/§9.5 (draw counts include shadow maps; tiers), §9.4 (weather: `weather.wetness`), §10.2 (terrain: ground weights per vertex, `content/world/layout.ts` surfaces), §12 (`SurfaceMap`, `terrain-surface.ts`), §15 (AI)
- `src/game/ai/creature.ts` (`CreatureSim`: `mover.{x, y, z, yawRad, speedMps}`, `gait`, `lod`), `src/game/ai/creature-runtime.ts` (`CreatureRuntime.list()`), `src/game/ai/Creatures.tsx` (where `<Footprints>` is mounted; you replace the stub in `footprints/Footprints.tsx`, not this file)
- `src/game/world/terrain-surface.ts`, `src/game/world/surface-map.ts`, `src/engine/procgen/terrain.ts` (how ground weights / surfaces are known on the CPU), `src/game/atmosphere/weather.ts` (`wetness`), `src/game/world/world-uniforms.ts`
- `src/game/world/poi-decals.ts` (an existing decal approach for POIs), `src/game/world/grass-material.ts` or `road-material.ts` (TSL material patterns here), `src/engine/render/layers.ts` (render layers; prints don't cast shadows)

## Files owned (ONLY these may be created or modified)
- `src/game/ai/footprints/**` (the trail, the emitter, the surface rule, the renderer and its TSL material, `Footprints.tsx`, which replaces the orchestrator's stub with the same props) with unit tests for the pure parts
- `src/content/tuning/footprints.ts` (new: every number: stride, lateral offset, size, fade, caps per tier, which surfaces and wetness take a print)
- `tests/e2e/footprints.spec.ts` (new)
- `.claude/briefs/P13-T8-footprints.md` (this file)

Not: `Creatures.tsx`, `creature-runtime.ts`, the brain, `GameRoot.tsx`, `LevelScene.tsx`, the body (`src/game/ai/body/**`, another worker's), `package.json`, `PROGRESS.md`, `docs/**`. Need another file? Write it under Blockers and stop.

## Interfaces / contracts to honor
```ts
// src/game/ai/footprints/Footprints.tsx: keep these props (the orchestrator's mount passes them).
export type FootprintsProps = {
  /** The creatures in play: prints are laid along the near ones' movement. */
  readonly creatures: () => readonly CreatureSim[];
  /** The ground's surface under (x, z) in the open world, or null (test levels: no prints unless debug). */
  readonly surfaceAt: ((x: number, z: number) => SurfaceId | null) | null;
  /** 0–1, how wet the ground is now (the weather's wetness). */
  readonly wetness: () => number;
  readonly quality: QualityStore;
};
export function Footprints(props: FootprintsProps): ReactElement | null;
```
- Emission (a Scheduler system, `update` phase, after locomotion, order ~45): per near creature, one print per stride of travelled distance (from the tuning; the crawl gait leaves hand-and-foot prints or none: your call, say which), alternating feet with a lateral offset, **yaw = travel + π** (backward), on the ground under the foot (y from the creature's `mover.y` plus the slope from a cheap probe or the surface normal; the print must lie on the ground, no floating or z-fighting: offset toward the camera in the material or a polygon offset), only where the surface and wetness take a print.
- Trail (pure, preallocated ring of `cap` prints): `add(x, y, z, yawRad, nx, ny, nz, foot, atS)`, oldest overwritten at the cap, age-based fade (`fadeInS`, `holdS`, `fadeOutS`), `count`, iteration for the renderer without allocation.
- Renderer: one `InstancedMesh` (or shader instancing per ADR-0014 if that's the pattern) of a small quad, a TSL material drawing a bare-foot shape procedurally (heel, sole, five toes) in the quad's UV space, darkening and adding wet gloss to what's under it (alpha-blended, depth test on, depth write off), per-instance fade; `count` = live prints (0: no draw). No shadows. Count the draws: 1 when any exist.
- Debug: `__DS__.footprints.{ trail(from: [x,z], to: [x,z]) /* lays a line of prints as if she walked it, wherever the ground takes them; debug only */, clear(), stats() /* live, cap, emitted, refused (surface/dry) */ }`, `state().footprints`.

## Steps
- [x] s1. Tuning + the trail (pure) + tests (ring overwrite at the cap, fade curve, alternating feet, yaw backward).
- [x] s2. The surface rule (pure: surface + wetness → takes a print, and how strongly) + tests; find how to know the open world's surface at (x, z) on the CPU (terrain ground weights / `SurfaceMap`): implement `surfaceAt` in your folder if it needs code (the orchestrator wires it).
- [x] s3. The emitter system + tests with a fake creature walking a path (stride spacing, feet alternate, backward yaw, nothing on dry ground).
- [x] s4. The renderer and TSL material; caps per quality tier; dispose.
- [x] s5. E2E `tests/e2e/footprints.spec.ts` (state-only, CI-capable): in the open world after rain (`?weather=rain`, or wetness pinned), `__DS__.footprints.trail(...)` across mud/forest lays prints, `stats().live` ≤ cap, prints fade to 0 after the fade time (clock scaled), none on the asphalt highway or when dry; and with a creature (`__DS__.spawn('chudail', …)` walking), prints appear behind her.
- [x] s6. Runtime check on your own port (`pnpm dev --port 5184`; private headless Playwright script; the MCP browser is shared): screenshots on WebGPU and `?renderer=webgl` of a trail at night under the torch, close (the foot shape, toes pointing back along the trail) and from standing height; draw calls before/after (1 added), frame time unchanged within noise.
- [ ] s7. `pnpm check` green (**`pnpm check`**), commit per step (`feat(ai): … [P13.8/sN]`), **Docs notes** (ARCHITECTURE §15 footprints, GDD §8.1 as built, the draw count), status done.

## Acceptance criteria
- [ ] Prints backward, alternating, on the slope, only on mud/wet ground, fading, capped per tier; one draw when any exist, none otherwise.
- [ ] Screenshots on both renderers; no console errors; no per-frame allocation.
- [ ] Unit tests and the E2E pass; `pnpm check` passes.

## Verification commands
```bash
pnpm check
pnpm test -- footprint
pnpm --config.verify-deps-before-run=false exec playwright test tests/e2e/footprints.spec.ts --project=webgl
```

## Out of scope
- The creature's movement, brain, body; sounds; the Director playing the prints up (P14).

## Blockers
_(none)_

## Resume Log
- 2026-11-11 created by orchestrator (spawn once the creature runtime and the `Footprints` stub are committed)
- 2026-11-11T08:45:38Z s1 done: tuning (content/tuning/footprints.ts), the ring trail (trail.ts) and the stride helpers (stride.ts: step length, backward yaw, alternating lateral feet) + 11 tests; verified: pnpm check → green (181 files, 1588 tests)
- 2026-11-11T08:46:57Z s2 done: surface-rule.ts (printStrength/surfaceTakesPrints: mud even dry, forest floor/grass/gravel by wetness, never stone/wood/puddle) + createFootprintSurface(world, { wetness }) (null on paved roads and their ribbon edge, else the terrain's surface) + 6 tests; verified: pnpm check → green (182 files, 1594 tests)
- 2026-11-11T08:48:54Z s3 done: emitter.ts (per-creature walks: one print per step of travel, feet alternating, toes back, probe + surface + wetness rules, refusal counters, debug walkLine; crawl leaves none) + footprints.system.ts (ai.footprints, update order 45: clock, emit, expire) + 9 tests with fake creatures; verified: pnpm check → green (183 files, 1603 tests)
- 2026-11-11T17:07:24Z s4 done: footprint-material.ts (TSL, shader-instanced quad on the ground's slope; SDF bare foot: heel, outer arch, ball, 5 toes; dark glossy interior, lighter rim, normal from the field's gradient; GPU fade; polygon offset) + footprint-mesh.ts (one InstancedBufferGeometry mesh, instanceCount = live, rewritten only on trail change, no shadows, never culled, warm-compiled at 0 instances) + Footprints.tsx (Rapier heightfield-only probe, surface fallback from the level's world, caps per tier via quality.subscribe, __DS__.footprints + state().footprints, dispose) + 2 mesh tests; runtime: draws +1 (243→244 WebGPU, 166→167 WebGL), no console errors; verified: pnpm check → green (184 files, 1605 tests)
- 2026-11-11T17:13:36Z s5 done: tests/e2e/footprints.spec.ts, 2 state-only tests at sthaan-highway in the rain: debug walks (none along the highway, prints only >4.1 m off its centreline with toes back, feet alternating, live = cap after more than cap laid, 0 live/drawn after age(lifeS), none when dry: refused.dry) and a spawned Chudail drawn by noise leaves >=3 prints, the newest within 6 m of her, toes back along the trail; verified: throwaway config on 4184 → webgl 2/2 (33 s each), webgpu 2/2 (7-9 s), CI=1 webgl 2/2 (39 s); pnpm check → green
- 2026-11-11T17:16:50Z s6 done: dev server :5184 (scratch Vite config), private headless Playwright (scratchpad p13t8/verify.mjs), ?level=world&spawn=kaal-ghat&time=22:30&weather=rain&quality=high, a 10 m debug walk on the river-bank mud under the torch: scene draws 168→169 (WebGPU) and 166→167 (WebGL), vsync frame 16.67 ms unchanged (p95 17.6→17.6 / 17.7→17.7), uncapped 3.07→2.91 ms (p95 4.0→3.5) WebGPU and 4.23→4.19 ms (p95 5.3→5.2) WebGL; screenshots standing + close on both renderers (prints read as dark feet with a pale rim, toes back toward the walker's start), daylight macro; no console errors; verified: verify.mjs runs → 'errors none'
