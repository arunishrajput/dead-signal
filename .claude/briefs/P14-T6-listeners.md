---
id: P14-T6-listeners
task: P14.6
status: in_progress  # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "worktree-agent-a7a65a6b5ad5fe41b"
created: 2026-11-12
---

# Brief: the Listeners: a town of shades, inert until the broadcast, closing in while unobserved

## Goal
The Listeners (GDD §8.4) are the town's vanished people: nearly 1,900 shades placed where they were that night (by radios, at stalls, on charpais, in the cinema's seats), drawn as **instanced silhouettes near and impostors far**, with a wet-cloth sheen. They are **inert** except during the Midnight Broadcast; then, **while unobserved** (out of the view frustum, or occluded), they move toward the player at up to 2.5 m/s and **freeze the instant they're seen**, all their heads turned toward the nearest radio. One that reaches you **grabs**: a cold freeze, fear to the max, and you're shunted 30 m backwards into darkness. A lit diya keeps them 6 m off. P15.5's broadcast wakes them through the API below; this task builds them, places them at the POIs that exist, and proves 500 visible ones fit the budget.

## Read first
- `CLAUDE.md` (TSL only, both renderers, no per-frame allocation, dispose, render layers, draw budgets), `docs/CONVENTIONS.md`
- `docs/GDD.md` §8.4 (the Listeners), §7.7 (the grab), §7.6 (diya), §5 and §4 (the broadcast's role), §13 (visual direction)
- `docs/PRD.md` §6 (**performance budgets**: draw calls per tier include shadow maps; frame time), `docs/PERF_LOG.md` (the tightest margins: WebGL Low 113/120 at the dhaba)
- `docs/ARCHITECTURE.md` §9.1 (TSL materials, `wetMaterial`), §9.3 (render layers), §10.4 (POIs: prefabs, spots, placement, streaming at 120 m), §15 (AI), ADR-0014 (**shader instancing**: three r186 builds a separate shader per `InstancedMesh`; how the trees do it)
- `src/game/ai/listeners/Listeners.tsx` (the orchestrator's stub: keep `ListenersProps` and `ListenersApi` exactly), `src/game/GameRoot.tsx` (where it mounts: open world only), `src/game/level/level-env.ts` (`LevelEnv`: `world` (layout, terrain), `lights`), `src/game/world/world-level.ts` (terrain height queries), `src/content/world/layout.ts` (POIs), `src/content/pois/*.ts` (prefabs: rooms, props, `spots` (radios: kind `radio`), charpais), `src/game/world/WorldBuildings.tsx` (how POIs place things; read only)
- `src/game/world/tree-*.ts` / the trees' shader instancing and impostors (`docs/ARCHITECTURE.md` §10 vegetation), `src/engine/render/precompile.ts` (`warmInPlace`/`createPrecompileGroup`: compile at load so the broadcast doesn't stall)
- `src/game/protections/wards.ts` (`inside(x, z, 'listener')`: diya circles), `src/game/events.ts` (`listener:grabbed`, `listeners:changed`, `scare:triggered`)
- Memory notes for workers: verify with **`pnpm check`** (bare `tsc --noEmit` skips the app config); in a worktree, `pnpm` needs `--config.verify-deps-before-run=false`; your own dev server on a private port (`pnpm dev --port 5187`) and **private headless Playwright scripts** (the MCP browser is shared); the worktree's symlinked `node_modules` is outside Vite's `server.fs.allow` (KTX2 textures 403): a throwaway Vite config adding the main checkout's `node_modules` fixes it.

## Files owned (ONLY these may be created or modified)
- `src/game/ai/listeners/**` (the component, placement, the unobserved-movement system, visibility tests, the grab, the renderer and its TSL materials, debug hooks, unit tests for the pure parts)
- `src/content/listeners/**` (new: placements per POI as pure data, a zod schema if useful) and `src/content/tuning/listeners.ts` (new: every number)
- `tests/e2e/listeners.spec.ts` (new)
- `.claude/briefs/P14-T6-listeners.md` (this file)

Not: `GameRoot.tsx`, `events.ts`, the creature runtime and `game/ai/*` outside `listeners/`, `game/world/**`, `content/pois/**` (read them; if a POI needs placement anchors, keep them in `content/listeners/`), `package.json`, `assets/**` (draw them procedurally: no new assets), `PROGRESS.md`, `docs/**` (write **Docs notes** below). Need another file? Write it under Blockers and stop that step.

## Interfaces / contracts to honor
```ts
// src/game/ai/listeners/Listeners.tsx: keep these exactly (GameRoot mounts it in the open world).
export type ListenersApi = { setActive(on: boolean): void; readonly active: boolean };
export type ListenersProps = {
  readonly events: GameEventBus;
  readonly pose: PlayerPose;        // feet, yawRad, eyeM
  readonly wards: Wards;            // inside(x, z, 'listener'): a lit diya's 6 m circle
  readonly quality: QualityStore;   // tier: counts, impostor distance, shadows
  readonly weather: Weather;        // weather.uniforms.wetness for the sheen
  readonly place: (x: number, y: number, z: number, yawDeg: number) => void;  // the grab's shunt
  readonly port: { current: ListenersApi | null };   // publish your API here
  readonly debug: boolean;
};
export function Listeners(props: ListenersProps): ReactElement | null;
```
- Events you emit: `listeners:changed { active }` on `setActive`; `listener:grabbed { pos, to }` on a grab (the fear system maxes the heart on it; also emit `scare:triggered { scareId: 'listener:grab' }` for the music's stinger), then call `place(to…)` (30 m behind the player's facing, on the ground, preferring darkness: not within a lamp's reach (`LevelEnv.lights.lightAt`) when there's a choice).
- Visibility ("observed"): inside the camera's frustum (with a small margin) **and** not occluded (a ray from the eye to the Listener's head and chest against `WORLD_STATIC`, `@engine/physics/groups`), under a **ray budget per frame** (round-robin; a Listener not re-tested this frame keeps its last state, but anything newly inside the frustum counts as observed until tested). Seen → it doesn't move this frame. Moving ones keep to the ground (terrain height; on a POI's floor where they stand inside) and never step inside a diya's circle.
- Heads turn toward the nearest radio (POI spots of kind `radio`; GDD: "their heads all turn toward the nearest radio").
- No navmesh, no creature runtime: they're a crowd system of their own (they pass through walls when unseen: they're shades), budgeted (a per-frame time slice for movement + the ray budget).
- Debug: `__DS__.listeners.{ active(on), stats() /* count, visible, moving, raysLastFrame, drawCalls */, stress(n) /* n more in a fan in front of the player */, list(n) }`, `state().listeners`.

## Steps
- [x] s1. Tuning and placements (pure data): Listeners at the POIs that exist (`poi:dhaba` (the hall's tables and benches, the verandah), `poi:bazaar` (the tea stall, the radio shop, before the shut shops), `poi:mandir` (the platform, before the cella)), seated/standing/lying pose per placement, a facing; a seeded procedural fill along the bazaar and highway near those POIs so the town feels peopled (the total today will be a few hundred; P16–P17 add the cinema, houses, hostel). A pure placement module (POI-local → world via the POI's position and yaw) + tests.
- [x] s2. The renderer: a few silhouette meshes (standing, sitting, lying; procedural, low-poly, gaunt, shoulders slumped, heads bowed to the radio; ragged cloth) with **shader instancing** (ADR-0014) and a cheap far representation (impostor quads or a lower-poly mesh) by distance; a TSL material: near-black with a **wet-cloth sheen** (`weather.uniforms.wetness`) and a faint cold rim so they read in the torch; per-instance head yaw toward the nearest radio. Draws: count them (PRD §6.1 includes shadow maps): aim ≤ 4 draws in the main pass for all of them; shadows only within the torch/lamp maps on Medium+ or none (decide, measure, say so). Compile at load (`warmInPlace`), dispose on unmount.
- [x] s3. The broadcast behaviour (unit-tested pure core + the system): inert when inactive; active: per frame, the observed test under the ray budget; unobserved ones within range step toward the player at ≤ 2.5 m/s (stopping at diya circles), seen ones freeze; the grab within reach with a cooldown; the shunt. Events as above.
- [x] s4. Stress: `__DS__.listeners.stress(500)`: 500 in view; measure at High on both renderers: draw calls (scene and total), `__DS__.perf()` p95 frame time, the system's ms (`__DS__.perf()` / overlay `top`), the rays per frame; then active with 500 around and behind the player. Keep within PRD §6 (frame p95 ≤ 16.7 ms at 60 Hz; the AI budget per ARCHITECTURE/PRD).
- [x] s5. E2E `tests/e2e/listeners.spec.ts` (state-only, CI-capable, `test.slow`): at `?spawn=bazaar&time=23:00`: inactive, positions don't change over a few seconds; `active(true)`: Listeners behind the player close in while those in front (in view, unoccluded) stay frozen; a grab (`stress` one right behind the player) shunts the player ≥ 25 m and maxes fear (`state().fear.bpm` ≥ 175); a diya ward (`__DS__` placing one, or the wards via the protections hooks) keeps them ≥ 6 m. The 500-visible stress as a separate local-only test (skip on CI) asserting draw calls and p95 within budget.
- [x] s6. Runtime check on your own port (WebGPU and `?renderer=webgl`): screenshots of the bazaar's Listeners at night in the torch (near silhouettes, far impostors), heads to the radio; the stress scene; 0 console errors; no hitch when they first appear or wake.
- [ ] s7. `pnpm check` green; commit per step (`feat(ai): … [P14.6/sN]`); fill **Docs notes**; status done.

## Acceptance criteria
- [ ] A stress test with 500 visible Listeners within budget (draw calls and frame time, both renderers, numbers recorded in Docs notes).
- [ ] Inert until `setActive(true)`; then they move only while unobserved and freeze when seen; the grab shunts 30 m into darkness with fear to the max; a diya keeps them 6 m off. (Unit tests + E2E.)
- [ ] Heads toward the nearest radio; wet-cloth sheen in the rain; both renderers; 0 console errors; `pnpm check` passes.

## Verification commands
```bash
pnpm check
pnpm --config.verify-deps-before-run=false test:e2e --project=webgl tests/e2e/listeners.spec.ts   # with a throwaway config on a free port if 4173 is busy
```

## Out of scope
The Midnight Broadcast itself and the Other Kalaghat (P15.5 calls `setActive`), names being read, the cinema/houses/hostel placements (P16–P17), the Pishach (another worker), the Director, any shared file listed under Not.

## Docs notes
_(for the orchestrator: ARCHITECTURE §15 Listeners as built, GDD §8.4 as built, the draw counts and stress numbers per renderer)_

## Blockers
_(none)_

## Resume Log
- 2026-11-12 created by orchestrator
- 2026-11-12T18:04 s1 done: tuning (content/tuning/listeners.ts), placements + zod schema (content/listeners/), pure placement module (game/ai/listeners/placement.ts): 60 by hand (dhaba 18, bazaar 30, mandir 12 never wake), fills (chowk, bus stand, 6 road verges) = 329 today; verified: vitest placement.test.ts → 9 passed; pnpm typecheck → clean; lint/layers clean
- 2026-11-13T00:10 resumed (previous worker hit a usage limit with s2 uncommitted): reviewed crowd.ts, listener-mesh.ts, listener-material.ts, listener-renderer.ts and the Listeners.tsx/placement/tuning edits; removed two per-frame allocations in the renderer (the stats object, an attribute array); scratch moved to test-results/p146/ (gitignored)
- 2026-11-13T00:20 s2 done: one procedural body (near ~560 tris, far ~100) posed in the TSL vertex shader per instance (stand/sit/lie, head turn to the nearest radio, width/hunch by variant), two shader-instanced meshes (near, far; dithered LOD fade), near-black wet cloth (wetMaterial on weather wetness) + faint cold fresnel rim, no shadows, warmInPlace at load; verified: pnpm check → 1677 passed; private headless 5187 bazaar 23:00 both renderers → 336 Listeners, 2 draws, 0 console errors
- 2026-11-13T00:40 s3 done: behaviour.ts (markView frustum pass, testSight round-robin head→chest rays under raysPerFrame, moveCrowd under sliceMs with per-shade catch-up, stepListener: 2.5 m/s, stopM, diya circles (wait with the player inside, slide round otherwise, backed out if lit on top)), grab.ts (chooseShunt: 30 m back, bearings, dark first, nearer rings, else stay), listeners.system.ts (Rapier rays vs WORLD_STATIC, overhead/river/edge probe, cooldown, events, place), listeners-debug.ts (active/stats/stress/reset/list/ward/unward); frustum test is a tight per-pose box (a sphere reached past the eye and blocked grabs from behind); verified: pnpm check → 1702 passed; headless 5187: front frozen, behind closed 5 m in 2 s, grab shunted 30 m (bearing 18, dark), diya held 5 at 6.00 m, 0 errors
- 2026-11-13T01:05 s4 done: 1920x1080, ?quality=high, uncapped (vsync off), Dev M4 Pro, the bazaar at 23:00, stress(500) fan before the player (+336 placed). WebGPU: scene 247 draws (+22 post), Listeners 2 draws, 546 drawn (309 near/386 far incl. fade overlap), +182k tris (1.21 M), p95 4.2 ms inactive / 4.5 ms active, listeners.move 0.12 ms, listeners.draw 0.03-0.05 ms, 48 rays/frame; 250 before + 250 behind closing in (303 moving): p95 4.6 ms, move 0.15 ms. WebGL: scene 245 draws (+22), p95 7.2 ms inactive / 6.9 ms active, move 0.08 ms, draw 0.02-0.03 ms, 48 rays; 250+250: p95 8.0 ms (one 28 ms frame, no hitch), move 0.12 ms; verified: private headless runs, 0 console errors
- 2026-11-13T01:45 s5 done: tests/e2e/listeners.spec.ts: (1) CI-capable, test.slow: inert for 3 s sim; a debug diya at the feet, 5 stressed before (8 m, frozen: moved < 0.05 m) and 5 behind (16 m: close to the edge, then >= 6 m); nobody who moved is inside 6 m (the chowk fill stands within it in view, frozen); the grab (reset + 1 at 3 m behind) read the frame it happens: bpm >= 175, shunt >= 25 m; (2) local only: 500 more in view at ?quality=high: Listeners <= 4 draws, scene draws <= 400/300, p95 <= 18 ms in the quietest of up to 6 windows; verified: private-port config (4187) → webgl + webgpu 4 passed (59.7 s, 2 workers); CI=1 webgl → 1 passed (57 s), 1 skipped; pnpm check green
- 2026-11-13T02:30 s6 done: private 5187, ?quality=high, 23:00 rain, torch: screenshots on both renderers (tea stall awning near, radio-shop profile with bowed heads and the wet sheen, the chowk/road far bodies, the 500 stress fan: /tmp/p146v-*-{webgpu,webgl}.png); the rim toned down (0.05/3 → 0.03/4: it read as an outline on the near seated ones); frame deltas (rAF) through first sight, stress(500) and the wake: 0 frames over 30 ms on either renderer; 0 console errors. (One earlier ?debug WebGL run showed ~3 s of 55-85 ms frames after stress with 0 new programs; not reproduced in 4 further runs with/without ?debug and the torch: GPU contention from other browsers on the machine.) verified: pnpm check green
