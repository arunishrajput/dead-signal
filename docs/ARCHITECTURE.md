# DEAD SIGNAL: Architecture

This describes **how the game is built**: structure, runtime model, contracts and recipes. Rules marked **(hard)** are enforced by review and tooling; breaking one needs an ADR.
Items marked **[verify in PN]** are design intent that the named phase must confirm against the installed library versions, then update here.

---

## 1. Principles
1. **Simulation is imperative, composition is declarative.** React and R3F build the scene graph and UI. Per-frame logic lives in plain TypeScript **systems** run by one ordered **Scheduler**.
2. **Data-driven content.** Items, POIs, creatures, scares, quests, tuning and strings are typed data in `src/content`, validated by zod.
3. **Deterministic world.** Terrain, scatter and placement are pure functions of `(seed, coords, authored layout)`, so they're testable, cacheable and reproducible in workers.
4. **Budgets first.** Every expensive subsystem has a per-frame budget (PRD §6) and a quality-tier knob.
5. **Both renderers, always.** WebGPU first; WebGL2 (via WebGPURenderer's fallback backend) must render every feature, degraded gracefully where necessary.
6. **Resumable development.** Small modules, explicit contracts, tests, and docs kept in sync, so any session can pick up any module cold.

## 2. Tech stack
Exact versions live in `package.json` (pinned exact; `saveExact` in `pnpm-workspace.yaml`). Installed and verified in P0.4 (2026-10-24); `pnpm peers check` reports no issues.

| Concern | Choice | Installed version | Notes |
|---|---|---|---|
| UI framework | react + react-dom | 19.3.1 | R3F 9 peer range `>=19 <19.4` (bump React only together with R3F) |
| 3D engine | three.js (`three/webgpu`, `three/tsl`) | 0.186.1 (+ @types/three 0.186.0) | WebGPURenderer, NodeMaterials, TSL, built-in post |
| React renderer | @react-three/fiber | 9.8.2 | async `gl` factory for WebGPURenderer |
| Helpers | @react-three/drei | 10.7.9 | **Allowlist only** (§9.6). Brings its own nested stats-gl 2.x; we use our direct stats-gl |
| Physics | @react-three/rapier (→ @dimforge/rapier3d-compat 0.19.2) | 2.2.0 | KCC, heightfields, raycasts; manual stepping. rapier3d-compat is also a **devDependency at the same pin** (P2.3) so unit tests run the real controller in a headless world; keep the two versions equal (one copy in the lockfile) |
| State | zustand (vanilla `createStore` + `useStore`) | 5.0.16 | meta/game state only |
| Validation | zod | 4.6.7 | content schemas, saves, URL flags |
| Storage | idb-keyval | 6.3.0 | IndexedDB saves |
| Navigation | recast-navigation (+ @recast-navigation/three) | not installed yet (P13) | tiled navmesh in a worker **[verify in P13: vs navcat]** |
| Noise | simplex-noise | 4.0.3 | plus our own fbm/warp utilities |
| Debug | stats-gl, leva (dev-only, lazy) | 4.2.3 / 0.10.1 | stats-gl supports WebGPU |
| Build | vite (+ @vitejs/plugin-react) | 8.3.5 (+ 6.1.2) | Rolldown/Oxc |
| Language | TypeScript (native `tsc`) | 7.0.2 | strict; decision in ADR-0006 |
| WebGPU types | @webgpu/types | 0.1.74 | `navigator.gpu` and GPU* types (not in TS's DOM lib) |
| Lint/format | @biomejs/biome | 2.6.2 | plus a custom layer check script |
| Unit tests | vitest | 5.0.5 | |
| E2E | @playwright/test (+ Playwright MCP for agent runtime checks) | 1.64.1 | |
| Node types | @types/node | 26.6.5 | configs, scripts, e2e only (`tsconfig.node.json`) |
| Assets | gltf-transform, toktx (KTX-Software 4.4.2), ffmpeg 9.0.1, optional Blender 5.2.3 (headless) | | `scripts/assets/*` |
| Runtime / package manager | Node / pnpm | 26.8.2 (`.nvmrc` 26) / 11.21.0 | `packageManager` field pinned |
| CI | GitHub Actions | | typecheck, lint, test, build, e2e (WebGL project) |

**One three.js instance (hard).** Our code imports `three/webgpu`, `three/tsl` and `three/addons/*`, **never bare `three`**. Libraries (R3F, drei, rapier, three-stdlib) import bare `three` (the WebGL build). Both builds re-export the same `three.core.js`, so core classes are one instance. Keep exactly one `three` version in the lockfile. There is **no** `three` → `three/webgpu` alias: it breaks three-stdlib's WebGL-only imports. Verified in P0.7; see ADR-0008, including its bundle cost (≈ +85 KB gzip) and revisit trigger.

## 3. Directory structure
```
dead-signal/
├─ CLAUDE.md · PROGRESS.md · README.md
├─ docs/ (PRD, GDD, ARCHITECTURE, BUILD_PLAN, SESSION_PROTOCOL, CONVENTIONS, ASSETS, MANUAL_SETUP, adr/)
├─ .claude/ (settings.json, skills/, agents/, briefs/)
├─ .github/workflows/ci.yml
├─ assets/manifest.json            # asset sources + licenses (committed)
├─ assets-src/                     # raw downloads (gitignored, reproducible via assets:fetch)
├─ public/
│  ├─ assets/{models,textures,hdri,audio,fonts}/   # optimized, committed
│  └─ credits.json                 # generated license ledger
├─ scripts/
│  ├─ assets/{fetch,build,schema}.ts
│  ├─ blender/                     # optional headless bpy generators
│  ├─ world/preview.ts             # heightmap and layout previews → PNG
│  ├─ check-layers.ts              # enforces import rules
│  └─ claude/session-context.sh
├─ src/
│  ├─ main.tsx                     # entry: flags, error capture, app stores, mount <App/>
│  ├─ app/                         # shell: App, screens (Boot, Title, Loading, Game, Credits), providers
│  ├─ ui/                          # React DOM: HUD, menus, inventory, documents, subtitles, settings (CSS modules); debug/ (P2.8 `?debug` HUD)
│  ├─ engine/                      # game-agnostic (hard: never imports game/content/ui/app)
│  │  ├─ core/        scheduler, clock, events (createEventBus), log, flags, pool, math scratch
│  │  ├─ render/      renderer factory, capabilities, quality tiers, post pipeline, tsl/ node library, lights manager
│  │  ├─ physics/     rapier helpers, collision groups, query utils, heightfield builder
│  │  ├─ input/       devices, action map, rebinding
│  │  ├─ audio/       AudioEngine, buses, voices, spatial, occlusion, reverb, worklets/
│  │  ├─ assets/      registry, loaders (GLTF/KTX2/meshopt/audio), preload groups, ref-count cache
│  │  ├─ streaming/   chunk grid, chunk state machine, scheduler with budgets, worker pool
│  │  ├─ procgen/     rng, noise, poisson, geometry helpers, LOD helpers
│  │  ├─ save/        SaveSlice, SaveManager, storage adapters, migrations
│  │  ├─ ai/          perception, hfsm, blackboard, navigation wrapper, steering (generic)
│  │  └─ debug/       stats overlay, debug panel bridge, __DS__ registry
│  ├─ game/                        # Dead Signal specifics
│  │  ├─ events.ts    GameEvents map (typed)
│  │  ├─ stores/      zustand stores (flow, settings, player, inventory, narrative, world-deltas)
│  │  ├─ input/       game input wiring (actions from content, settings, __DS__.input)
│  │  ├─ level/       hand-built test levels (greybox): geometry, colliders, scene (§10.6)
│  │  ├─ player/      controller, camera rig, flashlight, footsteps, stamina, hiding
│  │  ├─ world/       terrain, roads, vegetation, scatter, buildings, pois, bounds
│  │  ├─ atmosphere/  time-of-day, sky, weather, fog, rain, wetness, lightning, other-kalaghat
│  │  ├─ interaction/ interactables, items, inventory logic, documents, radio
│  │  ├─ ai/          creatures (chudail, pishach, nishi, listeners, vetala), director, fear, scares
│  │  ├─ narrative/   flags, objectives, triggers, sequences, chapters, broadcast, riddles, endings
│  │  ├─ audio/       ambience, footstep sets, music states (content-driven)
│  │  └─ GameRoot.tsx # composes the R3F scene for a running game
│  ├─ content/                     # pure data + zod schemas (imports only zod/types)
│  │  ├─ schemas/  items/  pois/  world/  creatures/  scares/  quests/  tales/  documents/  audio/  strings/
│  │  └─ tuning/   player.ts, flashlight.ts, director.ts, … (GDD numbers)
│  ├─ workers/                     # chunkgen.worker.ts, navmesh.worker.ts, …
│  └─ generated/                   # build-script outputs (asset manifest types), committed
├─ tests/e2e/                      # Playwright specs (+ fixtures using window.__DS__)
└─ (configs) package.json · pnpm-workspace.yaml · vite.config.ts · tsconfig{,.base,.app,.node}.json · biome.json · vitest.config.ts · playwright.config.ts · .nvmrc
```
Path aliases: `@app/*`, `@ui/*`, `@engine/*`, `@game/*`, `@content/*`, `@workers/*`, `@generated/*`.

## 4. Layering (hard)
```
app ──▶ ui ──▶ game ──▶ engine
 │       │       │
 └───────┴───────┴──▶ content (data)    workers ──▶ engine/procgen, engine/streaming/worker-host, content
```
- `engine` imports only third-party packages and other `engine` modules.
- `content` imports only `zod` and type-only imports from `engine` (e.g. vector types).
- `game` may import `engine` and `content`, never `ui` or `app`.
- `ui` may import `game` (stores, read-only selectors, event types), `content` (strings), `engine` (types).
- `workers` may import `engine/procgen`, `engine/streaming/worker-host` (the worker side of the pool protocol, P4.3), `content` and `generated` at runtime, and the rest of `engine` as types only.
- `generated` (build-script output) may be imported by every layer except `engine` (`content` as types only).
- Files directly in `src/` (`main.tsx`) count as `app`. No layer may import Node built-ins (`node:*`) or reach outside `src/` with a relative path.
- **Type-only** means `import type` / `export type`. An inline `import { type X }` still loads the module under `verbatimModuleSyntax`, so it counts as a runtime import.
- `scripts/check-layers.ts` (`pnpm check:layers`, part of `pnpm check`) enforces exactly this matrix (its `RULES` table) and fails on violations with `src/<file>:<line>  '<specifier>'  <reason>`. Change this section and `RULES` together.
- **No Biome per-folder layer rules** (verified in P1.1, Biome 2.6.2): a folder `override` of `noRestrictedImports` *replaces* the global options instead of merging them, so each override would silently drop the global bare-`three` ban unless it repeated it, and the rule can't express "type-only allowed" per layer. `check-layers.ts` is the single enforcement point; Biome keeps only the global `three` ban.
- Folders from §3 are created by the task that first puts a real module in them (no empty placeholder modules).

## 5. Runtime overview
### 5.1 Boot sequence
1. `main.tsx`: parse URL flags (zod), install global error handlers (feeding the log ring buffer), mount `<App/>`.
2. `BootScreen`: capability detection (WebGPU adapter? WebGL2? WASM? Pointer Lock? AudioContext?), content/photosensitivity warning, choose backend (flag > setting > auto).
3. Load the **boot** preload group (fonts, title scene assets), then show the **Title** screen (its own small R3F scene: the radio on a windowsill).
4. New Game or Continue: lazy-load the **game chunk** (dynamic import), the **Loading** screen (progress plus lore tips) preloads the world-core group, initializes Rapier, starts workers, streams initial chunks around the spawn point, **pre-compiles shaders** (`renderer.compileAsync`), restores the save if any, then **Playing**.
5. Flow transitions are driven by the `flow` store's state machine (§11).

**As built in P1.9** (steps 3 and the title screen arrive in P12; asset groups, workers and streaming in their phases):
- `main.tsx` creates the app-level singletons (fatal store + global `error`/`unhandledrejection` handlers first, then settings and flow stores) and renders `Root` → `ErrorBoundary` → `App`. `Root` swaps everything for the **FatalScreen** once the fatal store holds an error (from the boundary, the global handlers, a scheduler system error, shader warm-up or a failed chunk load). The fatal screen shows the message, version + user agent, the last 40 log lines and the stack, with a focused Reload button.
- `App` (flow-driven): `useRenderSetup` (capabilities → backend → quality tier) runs under the **BootScreen** (content + photosensitivity warning, GDD §14; it offers the photosensitivity-mode toggle directly). Continue sends `bootComplete` + `startGame` (no title yet).
- `loading`: `import('@game/GameRoot')` fetches the **game chunk** (three, R3F, Rapier: ≈1.3 MB gzip); the entry chunk is ≈100 KB gzip (PRD §6.2 budget 1.2 MB). The **LoadingScreen** shows weighted progress over `game/loading.ts` steps: `code` → `renderer` (gl factory resolved) → `world` (Rapier WASM + bodies mounted) → `shaders` (`renderer.compileAsync(scene, camera)` in `engine/render/Warmup.tsx`) → `firstFrame` (3 rendered frames, which also compiles the post quad). The scheduler is paused during loading, but its `render` phase runs, so warm-up frames really draw. Then `__DS__.ready = true` and the screen becomes one full-screen **Click to begin** button (a user gesture, needed for pointer lock and, later, audio) → `loadComplete` → `playing`.

### 5.2 Renderer bootstrap (WebGPU-first)
Verified in P1.2 (three 0.186.1, R3F 9.8.2):
```ts
// engine/render/capabilities.ts: detectCapabilities(probes?, timeoutMs = 2000) → Capabilities (no three import)
// engine/render/backend.ts:      selectBackend({ flag, setting, caps }) → { ok, backend, source, fellBack } | { ok: false, missing }
// engine/render/renderer.ts:
export async function createRenderer(canvas: HTMLCanvasElement, opts: RendererOptions): Promise<WebGPURenderer>;
export function activeBackend(renderer: Renderer): Backend; // 'isWebGPUBackend' in renderer.backend
// game/GameRoot.tsx: <Canvas gl={async ({ canvas }) => createRenderer(canvas, …)}> plus extend(THREE from 'three/webgpu')
```
- **Selection** (pure, unit-tested): `?renderer` flag > renderer setting > auto. Auto picks WebGPU when an adapter arrives within 2 s and isn't a software fallback adapter (`adapter.info.isFallbackAdapter`), else WebGL. Asking for a backend the browser lacks falls back to the other one with a warning. No WebGPU **and** no WebGL2, or no WebAssembly (Rapier), shows the **unsupported** screen listing what's missing.
- Even with `forceWebGL: false`, `WebGPURenderer.init()` silently drops to WebGL2 when its own adapter request fails, so the reported backend always comes from `activeBackend()`, never from the request.
- R3F's `gl` factory parameter is typed `{ canvas: unknown }` and narrowed with `instanceof HTMLCanvasElement`: R3F's prop type uses a different `OffscreenCanvas` declaration than the DOM lib. R3F creates the renderer once per Canvas mount and ignores later `gl` changes.
- **Device lost:** `createRenderer` chains three's default `renderer.onDeviceLost` (it logs a `console.error` and stops all rendering on that renderer), then calls `opts.onDeviceLost`. The app remounts `GameRoot` (new `key` → new Canvas → new renderer) once (`MAX_RENDERER_RECREATES`), then shows the "graphics device lost" screen with a reload button (the save is intact). The WebGPU backend ignores losses with reason `destroyed`, so `device.destroy()` can't simulate one; WebGL loss is testable with `WEBGL_lose_context.loseContext()` (verified: recreate, then screen).
- Color: output sRGB; tone mapping happens in the post pipeline (AgX, tunable exposure).

## 6. Frame loop and Scheduler (hard)
One R3F driver component (`SchedulerDriver`, `engine/core/scheduler-react.tsx`) registers the game's single `useFrame` at priority 1. Verified in P1.3 (R3F 9.8.2): any subscriber with a positive priority makes R3F skip its own `gl.render()`, so the `render` phase draws the frame (`SceneRenderer` → `gl.render(scene, camera)`, replaced by the post pipeline in P1.7).

```ts
// engine/core/scheduler.ts (contract, implemented in P1.3)
export type Phase = 'input' | 'time' | 'preUpdate' | 'fixed' | 'update' | 'streaming' | 'lateUpdate' | 'render';
export type System = {
  readonly id: string;            // e.g. 'player.controller'
  readonly phase: Phase;
  readonly order?: number;        // within phase, ascending (default 0)
  readonly tickHz?: number;       // throttle (e.g. AI perception 10); default every frame
  enabled: boolean;
  init?(ctx: SystemContext): void | Promise<void>;
  update(ctx: SystemContext, dt: number): void;   // dt = fixed step for 'fixed', frame dt otherwise
  dispose?(): void;
};
export type SystemContext = { frame; elapsedS; frameDtS; alpha; substeps; paused }; // one object, mutated per frame
createScheduler({ fixedStepS = 1/60, maxSubsteps = 4, maxFrameDtS = 0.1, onSystemError?, now? }): Scheduler
// Scheduler: register(system) → unregister · frame(dtS) · ctx · paused · profile · phaseMs · phaseLastMs · droppedS · systems() · clear()
```
| Order | Phase | Typical systems |
|---|---|---|
| 1 | input | device polling → action states |
| 2 | time | game clock, time-of-day, weather state blend, chapter timers |
| 3 | preUpdate | player intent, Director, AI decisions (throttled, staggered), triggers |
| 4 | fixed (0–4 substeps @ 60 Hz, accumulator, dt clamp 0.1 s) | character controller, physics `world.step()`, kinematic doors |
| 5 | update | camera rig, flashlight, animation, interaction focus ray, audio listener/emitters, VFX, fear |
| 6 | streaming | chunk scheduling + main-thread builds within the time budget |
| 7 | lateUpdate | UI snapshot publish (10 Hz), debug overlays, `__DS__` stats |
| 8 | render | uniforms sync → post pipeline render |

- Physics (verified in P1.3, @react-three/rapier 2.2.0): `<Physics paused timeStep="vary">` plus `<PhysicsStepper/>` (`engine/physics/`), a `fixed` system calling the rapier context's `step(dt)`. `paused` stops Rapier's own `useFrame` stepping; `"vary"` makes `step(dt)` advance exactly `dt` (a numeric `timeStep` would run a second accumulator inside Rapier). While paused, Rapier's mesh sync uses alpha 1 (snaps to the latest step), so smooth player and camera motion interpolates with the scheduler's `ctx.alpha` instead (P2).
- **Registration:** `register()` returns an unregister function that also calls `dispose()`. Components own scene-scoped systems with `useEffect(() => scheduler.register(createX(...)), [scheduler, …])` (create the system *inside* the effect so StrictMode's double mount gets a fresh one). `useScheduler()` reads the `SchedulerContext` provided inside the Canvas by `GameRoot`. Duplicate ids throw. Registering or unregistering mid-frame is deferred to the frame end.
- **Throttling:** a `tickHz` system ticks at most once per frame and gets the time since its last tick as `dt`; whole missed periods are dropped. Systems sharing a rate are staggered by golden-ratio offsets, so they spread over frames without rebalancing. `tickHz` is rejected in the `fixed` phase.
- **Fixed step:** accumulator with a 0.1 s frame clamp and at most 4 substeps; leftover time beyond the cap is dropped and counted in `droppedS` (a stall indicator for the debug overlay).
- **Pause:** `scheduler.paused = true` skips the simulation phases (`time`, `preUpdate`, `fixed`, `update`) and freezes `elapsedS`; `input`, `streaming`, `lateUpdate` and `render` keep running so menus, overlays and the frozen frame still work, and the world keeps loading behind the loading screen (P4.4: streaming advances no simulation). The flow store drives it (P1.9).
- **Errors:** a system that throws in `init` or `update` is disabled and reported through `onSystemError` (the app routes it to the log and the fatal screen); the rest of the frame still runs.
- **Profiling:** with `profile` on (`?debug`), every phase and system is timed with `performance.now()` into preallocated, smoothed values (`phaseMs`, `systems()[].ms`) for the overlay, plus the latest frame's unsmoothed `phaseLastMs` (0 for phases a pause skips) for the perf recorder (§19). Not `performance.mark/measure`: those create timeline entries every frame (allocation and an ever-growing buffer).
- Systems are registered by feature modules (`registerPlayerSystems(scheduler, deps)`), never by React components mid-frame. React components may *own* a system's lifecycle (register on mount, dispose on unmount) for scene-scoped systems.

## 7. State management (hard)
| Kind | Where | Examples | Rules |
|---|---|---|---|
| **Hot simulation** | Mutable objects owned by systems (`PlayerSim`, `CreatureSim`, …) | position, velocity, perception, uniforms | Never in React state or zustand. Read by other systems through query APIs. |
| **Game/meta** | zustand **vanilla** stores in `game/stores` | flow state, settings, inventory, narrative flags, world deltas, sampled player stats | Serializable; persisted via SaveSlices; written by systems on change, not per frame |
| **UI ephemeral** | React local state | menu tab, hover | Never persisted |

- The HUD reads `playerStats` (stamina, battery, fear BPM), which a lateUpdate system publishes at ≤10 Hz with change detection. **Implemented (P2.8):** `game/stores/player-stats.store.ts` holds `{ staminaPct, exhausted, batteryPct, torchOn, torchFlickering }` in whole percents, so only visible changes reach React; `sampleStats(prev, source)` returns null when nothing shown changed. The store is created in `main.tsx` (the HUD lives outside the game's React tree, and `game` may not import `ui`) and passed to GameRoot, whose `player.stats` system (`lateUpdate`, `tickHz` from `content/tuning/hud.ts`) writes it. Measured: ≤10 writes a second at 30/60/144 FPS, none while nothing changes; 7.3 HUD commits a second while sprinting in the browser.
- **Settings store** (`game/stores/settings.store.ts`, P1.5): `createSettingsStore(storage)`, created once in `main.tsx` with `browserStorage()` (localStorage, or null when unavailable). State = `Settings` + `update(patch)` (nested groups merge one level deep) + `reset()`. Fields: `renderer`, `quality` (`auto` or a tier), `fovDeg`, `mouseSensitivity`, `invertY`, `volume.{master,music,sfx,ambience,voice}`, `subtitles.{enabled,size,background}`, `accessibility.{reduceMotion,photosensitivity,mouseSmoothing}`, `controls.{toggleCrouch, toggleSprint}` (P2.3, GDD §11 hold/toggle; crouch toggles by default), `bindings` (P2.1: rebound actions only, `{ [action]: InputCode[] }`; each entry validates on its own and an invalid one falls back to the default; `update({ bindings: { jump: undefined } })` resets one action); defaults and ranges in `content/tuning/settings.ts`. Persisted on every change as `{ version: 1, settings }` under `dead-signal:settings`. The zod schema is lenient per field: a corrupt or outdated value falls back to its own default, out-of-range numbers clamp, and storage errors are logged, never thrown. Moves to the SaveSlice framework in P12 (settings stay separate from saves, PRD §6.4).
- Selectors use `useStore(store, selector, shallow)` to avoid re-renders.

## 8. Events (typed bus)
```ts
// engine/core/events.ts (implemented in P1.4)
export function createEventBus<M extends Record<string, unknown>>(opts?: { onListenerError?; maxDepth? = 32 }): {
  on<K extends keyof M & string>(type: K, fn: (e: M[K]) => void): () => void;  // returns unsubscribe
  emit<K extends keyof M & string>(type: K, e: M[K]): void;                      // synchronous, subscription order
  listenerCount(type): number;
  clear(): void;
};
// game/events.ts
export type GameEvents = {
  'noise:emitted': { pos: Vec3; radius: number; source: 'player' | 'object' | 'radio' | 'creature' };
  'player:footstep': { pos: Vec3; surface: SurfaceId; speed: number };
  'item:picked': { itemId: ItemId; entityId: EntityId };
  'door:opened': { entityId: EntityId; slam: boolean };
  'flag:set': { key: FlagKey; value: FlagValue };
  'time:hour': { hour: number; day: number };
  'broadcast:started' | 'broadcast:ended': { night: number };
  'scare:triggered': { scareId: ScareId };
  'player:died': { cause: CreatureId | 'fall' };
  // … extended per phase; every new event is documented here.
};
```
Naming: `domain:verb-past`. Don't use events for per-frame streams (use query APIs). Listeners **must** unsubscribe on dispose.
- **Semantics (P1.4):** listener lists are copy-on-write, so subscribing or unsubscribing during an emit is safe: a listener added mid-emit first hears the *next* emit, and one removed mid-emit is skipped immediately. A throwing listener is isolated (the others still run) and reported to `log.error('events', …)`. Nested emits work; beyond 32 levels the emit is dropped and logged as a listener cycle.
- `game/events.ts` holds `GameEvents` and `createGameEvents()`; GameRoot creates one bus per game and passes it down. The planned map above is a sketch; an event becomes real when a phase adds it to `GameEvents`.
- **Real events (P2.4):** `noise:emitted { pos, radius, source }` (player movement and breathing as 4 Hz pulses while above zero, plus one-off landings; AI hearing in P13), `player:jumped { pos }`, `player:landed { pos, fallSpeedMps, surface }` (both from the fixed step), and (P2.6) `player:footstep { pos, surface, speedMps, foot }`, one per stride crossed in the fixed step, feet alternating (audio in P9). P2.7: `flashlight:toggled { on }`, `flashlight:shaken { boostS }`. P4.8: `player:out-of-bounds { pos, recoverTo, reason: 'outside' | 'below-ground' }` (the bounds system; the player teleports to `recoverTo`). Payload `pos` is a fresh `{ x, y, z }` per event.

## 9. Rendering
### 9.1 Materials (hard)
- Only node materials: `MeshStandardNodeMaterial`, `MeshPhysicalNodeMaterial`, `MeshBasicNodeMaterial`, `SpriteNodeMaterial`, `PointsNodeMaterial`, plus TSL `Fn` nodes. Shared node functions live in `engine/render/tsl/` (noise, fbm, triplanar, wind sway, wetness, grime layers, dither fade, fog helpers) and `game/**/materials/` for game looks.
- **Node library (P3.5b, `engine/render/tsl/`):** `triplanar.ts` (`triplanarColor`, `triplanarNormal` view space / `triplanarNormalWorld`: whiteout-blended normals in a right-handed Right × Up = N frame per projection, so textures stand upright and unmirrored on every face; `flipV` defaults on for KTX2), `weathering.ts` (`SurfaceNodes` = colour, roughness, metalness; `surface(hex, …)`, `rgb(hex)`, `noise01`/`coverageMask` over world-space MaterialX fractal noise; layers `grime` (patches, ground splash-back by local height, vertical streaks), `rust` (blotches, dark cores, metalness off), `peelingPaint` (crisp flakes over an under-layer with a lip shadow), `moss` (up-facing cushions)), `wetness.ts` (`wetSurface`: porous darkening then a water film, after Lagarde 2013; P7's weather uniform drives `wetness`), `dither.ts` (`bayer4`, `ditherMask(opacity)` for `material.maskNode`), `texture-set.ts` (P3.4). Layers chain (`moss(grime(base, …), …)`); colours come from `content/world/looks.ts` (GDD §13). Each weathering mask costs a few octaves of 3D noise per pixel (the seven-ball demo adds ~0.6 ms GPU at 1280×800 on the M4 Pro); bake to textures if one shows up in the timings at scale. `?level=materials` shows one ball per node.
- **Terrain splat (P4.7, `engine/render/tsl/splat.ts` + `game/world/terrain-material.ts`):** four ground layers (`TERRAIN_TUNING.material.layers`, `GROUND_MATERIALS` order) sampled from world XZ (terrain has no UVs), weights from the chunk's `ground` attribute nudged by low-frequency breakup noise, then height-blended (albedo luminance as height, Mitchell 2012); UVs warped by a low-frequency noise against tiling (no extra samples); biplanar rock (`triplanar.ts` `biplanarColor`/`biplanarNormalWorld`: only the major and median projections, weights minus the minor axis, so no seams; Quilez 2020) by slope (`TERRAIN_TUNING.rockSlope`, noise-broken) and height (the high rim); normal detail fading out by 60 m; a low-frequency brightness variation; `wetSurface` on top (`wetness` uniform for P7); the LOD tint (debug, a per-object uniform). Layers can share a normal map (`normalFrom`: grass uses the forest floor's, mud the gravel's). All low-frequency noise is evaluated per vertex (`vertexStage`). **Two materials:** `near` (normal maps; LOD-0 chunks) and `far` (no normal maps; LOD 1–2, and every chunk on Low): 10 and 6 texture samples per pixel. Both start flat-coloured (`LOOKS.ground`) and switch to the splat when the five texture sets load; the world's `onReady` waits for that (shaders compile behind the loading screen). Ground albedos are flattened at build time (ASSETS §3 `flatten`) so a 2–3 m tile doesn't read as a lattice. **Cost** (M4 Pro, 1281×862, `__DS__.gpuMs()` with `?debug`, splat over flat colours): +1.6 ms full-screen LOD-0 ground, +0.8 ms in a typical horizon view; the first version (22 samples, 8× anisotropy, per-pixel noise) cost +7.3 ms. Anisotropy is the biggest lever (`ASSET_TUNING.anisotropy` 2). Further cuts (texture arrays + two layers per pixel, per-tier anisotropy) are P18 follow-ups. Debug: `__DS__.terrain.textures(on)` (flat vs splat), `wetness(v)`, `lodTint`, `wireframe`, the Terrain panel folder.
- **Texture noise (P5.1, `engine/render/tsl/noise-texture.ts`):** `noiseTex(p, scaleM, offset?, level?)` samples a shared, tileable 256² RGBA texture of smooth gradient noise (four independent channels, baked at startup by `engine/procgen/periodic-noise.ts`), and `cellHash(cell)` a 64² white-noise texture for per-cell randomness. One fetch replaces a few hundred ALU ops of MaterialX's hashed noise per octave: the road material went from +3.2 ms to +0.1 ms GPU on WebGL (+0.7 ms on WebGPU; M4 Pro, 1280×800, road over ~40% of the screen) when its noise moved to textures. Use these for anything covering much of the screen (roads, vegetation); keep MaterialX noise for small props and the weathering layers. Inside a shader branch (`If`) pass `level`: implicit LODs need uniform control flow.
- **Roads (P5.1, `game/world/road-material.ts`):** one material per road kind (`content/tuning/roads.ts` looks), laid out in road space from the ribbon's `uv` (metres across, metres along) and `edge` (metres inside the paved edge): a crumbling edge through `maskNode` with mud washed over it, alligator cracks (warped Voronoi edges, behind a real `If` branch so the cell search runs only within 30 m and inside crack zones), potholes in the wheel paths, rectangular patches (`cellHash`), a worn dashed centre line, moss, and the shared `wetness` (puddles in potholes and ruts). Low-frequency masks run per vertex (`vertexStage`). The vertex shader lifts the ribbon by `liftPerM` per metre from the camera (coarser terrain LODs bulge up to ~0.3 m at its edges beyond 192 m) and a depth bias per kind settles overlaps at junctions. Roads draw before the terrain (`renderOrder` −1).
- **Wind (P5.6, `engine/render/wind.ts`, `engine/render/tsl/sway.ts`, `content/tuning/wind.ts`, `game/world/WorldWind.tsx`):** one global wind in `WorldUniforms.wind`: a direction that wanders (two incommensurate sines, ±25°), a base strength, and gusts, a two-octave field of the shared texture noise that travels downwind at `gust.speedMps`, so a gust rolls across the forest. `windStrengthNode(uniforms, xz)` (TSL, mip 0: vertex shaders and branches) and `wind.at(x, z)` (CPU, the same bytes through `sampleNoiseRgba`) agree, for P9's audio. `windSway(uniforms, { root, phase, bend, amplitudeM, swayHz, flutter? })` returns a world-space vertex offset (lean downwind with the local strength, rocking at the plant's own rate and phase, leaf flutter); add it in `positionNode` of an instanced mesh at the origin (three applies the instance matrix before `positionNode`, so `positionLocal` is world space there; use `positionGeometry` for the plant's own heights). `world.wind` ticks it in the update phase (paused with the game). Debug: `__DS__.state().wind`, `__DS__.wind.{set, at}`, the Wind panel folder.
- **Pre-compiling unseen materials (P5.1, `engine/render/precompile.ts`):** `Warmup`'s `compileAsync` frustum-culls, so a material nothing in view uses yet (a road kind across the valley) would compile on first sight, a hitch mid-play. `createPrecompileGroup(meshes)` draws one zero-area triangle per material (never culled; same attributes and mesh kind as the real thing) during loading and removes itself after 10 drawn frames, disposing after that frame is submitted.
- Uniforms: `uniform()` nodes owned by systems (e.g. `weather.wetness`, `fear.intensity`, `wind.vector`), updated in `update`/`render`. Never rebuild materials per frame. World materials share `game/world/world-uniforms.ts` (`wetness` today; P7's weather drives it).
- Material instances are shared and cached by key; instancing everywhere repetition occurs (InstancedMesh or BatchedMesh).

### 9.2 Post-processing pipeline
Built with three's TSL post-processing. **Verified in P1.7 (three 0.186.1) on WebGPU and WebGL2:** the class is `RenderPipeline` (`PostProcessing` is a deprecated alias since r183 and logs a warning), fed by `pass(scene, camera, { samples: 0 })`.
`scenePass (MRT: color, depth, normal, velocity as needed)` → **hdr stage:** `GTAO` (High+) → `volumetric fog composite` (P7) → `bloom` (Med+) → **AgX tone map (our `exposure` uniform) + sRGB** → **ldr stage:** `grading LUT` → `fear / Other-Kalaghat distortion` → `chromatic aberration` (High+) → `film grain` → `vignette` → `AA (FXAA / SMAA / TRAA per tier)` → canvas.
- The output transform sits **between** the stages, not at the end (ADR-0010): `pipeline.outputColorTransform = false`, then `renderOutput(toneMapping(AgXToneMapping, exposure, color), NoToneMapping, SRGBColorSpace)`. Grain, vignette and grading belong in display space, and three documents that FXAA needs sRGB input. The Canvas uses `flat` (renderer `NoToneMapping`) so nothing else tone-maps.
- `PostEffect { id; stage: 'hdr' | 'ldr'; order; tiers; enabled; build(input: Node<'vec4'>, ctx) => Node<'vec4'>; dispose? }` (`engine/render/post/pipeline.ts`). `createPostPipeline(renderer, scene, camera, { effects, quality, backend, exposure })` builds the graph once and rebuilds it only on `setQuality` (tier change) or `setEnabled` (debug toggle). Parameters are `uniform()` nodes, so tuning never rebuilds.
- `PostRenderer` (`engine/render/PostRenderer.tsx`) owns the pipeline inside the Canvas, registers the `render.post` system and rebuilds on quality changes. The game composes the stack in `game/render/post.ts` from `content/tuning/post.ts`. P1.7 ships grain (zero-mean, midtone-weighted, re-seeded per frame) and vignette (aspect-corrected round falloff); later phases add the rest.
- The scene pass has no MSAA (`samples: 0`) and the canvas has `antialias: false`: AA is a per-tier post effect.
- Debug: `__DS__.post.effects()`, `.active()`, `.toggle(id, on)`, `.setExposure(v)`; the `?debug` panel (P1.8) binds to the same calls.

### 9.3 Lighting and shadows
- Sun and moon: one directional light with CSM (`CSMShadowNode` from three addons **[verify in P6]**); cascades per tier.
- **LightManager** (engine): registers local lights with priority. Each frame (throttled to 10 Hz) it activates the N nearest/most important and gives shadows to the M closest per tier. Distance fade avoids pops. Flicker profiles come from content.
- Interiors: ambient override volumes; local lights only.

### 9.4 Sky, fog, atmosphere
TSL `SkyMesh` (Preetham-style) for day, a custom night sky node (stars, moon phase, cloud noise), and scene fog via TSL fog nodes (height + distance) tied to weather/time. Volumetric scattering is a separate pass (§P7).

### 9.5 Quality tiers
`engine/render/quality.ts` defines `QualityTier` and a `QualitySettings` object (PRD §6.1 table). Systems read their knobs from the active settings and subscribe to changes. Auto-detect (P8) runs a short benchmark scene; dynamic resolution scaling adjusts render scale within [0.6, 1.0] to hold the frame budget.
Implemented in P1.6:
- `QUALITY_PRESETS[tier]` holds every PRD §6.1 value (render scale, `maxPixelRatio`, budgets, shadows, view rings, vegetation, volumetric steps, post toggles and AA mode). Change the PRD table and the presets together.
- **Tier choice:** `resolveQualityTier({ flag, setting, detected })` = `?quality` (pins the tier for the session) > the `quality` setting (`auto` or a tier) > `detectQualityTier(caps)`. The heuristic: software adapter or ≤ 4 GB device memory → Low; Apple, NVIDIA, AMD → High; Qualcomm/ARM → Low; Intel, unknown or no WebGPU adapter info → Medium. It never picks Ultra (opt-in). P8's benchmark replaces it.
- **Runtime switching:** `App` creates a `QualityStore` (zustand: `settings`, `setTier`) and re-resolves the tier on every settings change, so changing the setting applies without a reload.
- **Pixel ratio:** `effectivePixelRatio(devicePixelRatio, settings)` = `min(dpr, maxPixelRatio) × renderScale`, passed as the Canvas `dpr` prop. That prop is the only source: R3F re-applies it on every Canvas render and on display changes, so a direct `setDpr`/`setPixelRatio` would be overwritten. `useDevicePixelRatio()` follows zoom and display moves with a resolution media query. Verified on a 2× context, both backends: Low 0.67, Medium 0.8, High 1.5, Ultra 2 backing pixels per CSS pixel, switched live.

### 9.6 drei allowlist (hard)
Allowed: hooks and pure-JS helpers, e.g. `useGLTF` (with our KTX2/meshopt-configured loader), `useProgress`, `PerformanceMonitor`, `Detailed` (LOD; verify). Not used because we have our own: `KeyboardControls`, `PointerLockControls`, `Bvh` (Rapier handles queries).
**Not allowed:** anything that ships GLSL `ShaderMaterial` or `onBeforeCompile`: `MeshReflectorMaterial`, drei `Sky`/`Stars`/`Cloud`/`Sparkles`, `MeshTransmissionMaterial`, `SoftShadows`, `ContactShadows` (verify), `Outlines`, etc. When in doubt, build it with TSL.

## 10. World and streaming
### 10.1 Coordinates
Meters, Y-up, +Z north. Origin is the bazaar chowk; world bounds are ±1024 m (playable about ±950 m). Float32 precision is fine at this scale, so there's no floating origin.

### 10.2 Chunks
- 64 m chunks gives a 32×32 grid (1,024 chunks). Key: `"cx,cz"` (integers, cx = floor(x/64)+16).
- **Ring radius** by tier (PRD §6.1) plus 1-chunk hysteresis for unloading. **Colliders and navmesh** only for the inner rings (r ≤ 2).
- **Chunk lifecycle:** `Unloaded → Requested → Generating (worker) → Generated (data) → Building (main thread, budgeted) → Active → Unloading → Unloaded`. Cancellation applies if the player moves away while a chunk is pending.
- **Priority:** distance, minus a bonus for being in the view direction, plus a bonus for movement direction.
- **Budgets:** ≤1 chunk build step per frame and ≤1.5 ms of main-thread streaming work (hard cap 2 ms). Heavy work (height sampling, normals, scatter placement, navmesh tiles) happens in **workers** and returns transferable typed arrays.
- **Chunk contents:** terrain mesh (LOD 0/1/2 by ring; skirts), heightfield collider (inner ring), scatter instance buffers (trees, bushes, rocks), road segments, POI parts overlapping the chunk, audio emitters, navmesh tile, interactables.
- **Chunk data** (P4.3, `engine/procgen/terrain-chunk.ts`): `generateTerrainChunk(terrain, grid, { cx, cz, lod, collider })` → transferable typed arrays: positions relative to the chunk's −x/−z corner (y absolute), normals by central differences over the LOD's own grid with a one-vertex apron (neighbours at the same LOD share edge vertices and normals exactly), 4 ground weights as normalized bytes, `Uint16` indices with a skirt on all four edges (`TERRAIN_TUNING.skirtDepthM` per LOD), the height range, and optionally LOD-0 heights in Rapier's heightfield order (column-major, rows along z). Cells split along the +x-corner–+z-corner diagonal, the same as Rapier's heightfield (verified with a saddle cell), so the LOD-0 mesh and the collider are one surface. 64 cells at LOD 0 (1 m), 32, 16. Measured in a worker on the M4 Pro: LOD 0 ≈ 7 ms, LOD 1 ≈ 2 ms, LOD 2 ≈ 0.5 ms.
- **Worker pool** (P4.3, `engine/streaming/worker-pool.ts` + `worker-host.ts`): `createWorkerPool({ create, size })` with `init(payload)` (broadcast; workers handle it before any job), `run(job, { signal, transfer })`, `stats()`, `dispose()`. One job per worker at a time, FIFO; an aborted job leaves the queue at once, or, if a worker has it, rejects at once and its late result is dropped. `defaultPoolSize(hardwareConcurrency)` = clamp(cores − 1, 1, 4). The worker side is `createWorkerHost(handler, post)` (`{ init, run }` → typed `done`/`error` messages); `workers/chunkgen.worker.ts` only wires `terrainChunkJobs()` to `self`, so unit tests run the identical path in-process. The main thread posts the terrain spec and grid (`game/world/terrain-workers.ts`). A level with `world` (`?level=world`) gets an `OpenWorld` (layout, spec, grid, main-thread `Terrain`) from `resolveLevel`, with one marker per POI on the terrain (`?spawn=<poi>`, facing the bazaar) and `?seed`; `__DS__.terrain.generate(cx, cz, lod?, collider?)` is a worker round trip for tests.
- **Streaming** (P4.4, `engine/streaming/chunk-streamer.ts`, generic over the chunk data): per chunk `unloaded → requested → generating → generated → active`; a shown chunk whose wanted LOD or collider changes regenerates while it keeps showing the old version, unwanted chunks unload at once (their jobs abort, late data is dropped), a failed job retries after 2 s. Distances are from the focus to a chunk's **nearest point**, so the rings are round (about 95 chunks at High instead of 121): load within `viewDistanceRings × 64 m` (quality tier), unload beyond it + 64 m; LOD 0 within 64 m, LOD 1 within 192 m, LOD 2 beyond (±16 m hysteresis); heightfield colliders within 128 m (+32 m). Replanning runs when the focus has moved 2 m. Jobs start in priority order (distance − 48 m × view alignment − 32 m × movement alignment − 160 m if a collider is missing), at most one per worker plus one. Builds: 8 per frame within 12 ms until everything within 128 m of the spawn is built (behind the loading screen; the level's `onReady` waits for it), then 1 per frame within 1.5 ms. Tuning in `content/tuning/terrain.ts`. `game/world/WorldTerrain.tsx` runs it as `world.streaming` (the `streaming` phase, which keeps running while paused) around `PlayerPose` (`game/player/pose.ts`: feet and yaw, created at the spawn by GameRoot, written by the player in `lateUpdate`). Debug: `__DS__.state().streaming`, `__DS__.terrain.{stats,chunk,resetMax}`, an overlay line, and with `?debug` a chunk map (top left: state colours, colliders outlined, the player and view). Measured (M4 Pro): the dhaba spawn area ready in ~0.7 s; a 760 m teleport rebuilt 93 chunks in 2.3 s at 1 build per frame (≤ 0.1 ms each without meshes); 40 crossings of a chunk boundary at three places caused no builds, cancels or unloads.
- **Chunk hub** (P5.1, `game/world/chunk-hub.ts`): the terrain announces each built chunk (`apply`, also on a LOD change) and each unloaded one; other world layers (roads, scatter) subscribe, and a late subscriber is first told about every chunk already shown.
- **Scatter** (P5.2, `engine/procgen/scatter.ts`, `content/world/scatter.ts` + `content/schemas/scatter.schema.ts`, `game/world/scatter-spec.ts`): where trees, undergrowth, rocks and debris stand, generated in the chunk workers with a chunk's **first** build (`TerrainChunkRequest.scatter`; it doesn't depend on the LOD, so later builds skip it and the chunk hub carries it forward). Rules are content: layers in order (`trees`, `undergrowth`, `rocks`, `debris`), each a Poisson spacing, a density per biome, height and slope bands (slope = 1 − normal.y), clearances beyond road verges, the river bank and POI pads (negative: may intrude, e.g. rocks into the bank), the layout's exclusion circles, and `avoid` radii from earlier layers; its variants (deodar/pine/oak, fern/bush, rock/boulder, log/stump/roots) share the layer's space and are picked by weight × biome factor × bands × a ground-weight preference. Each layer has one **toroidal Poisson tile** the size of a chunk, reused in every chunk under a per-chunk shift and one of the 8 square symmetries (no seams inside a chunk, cheap per chunk). Every candidate draws the same random numbers whether it survives or not, so a rule change doesn't reshuffle the rest. Output per variant: 8 floats per instance (x, y, z, yaw, scale, ground normal x and z, rank), sorted by rank (uniform random: a prefix is an even thinning, for lower tiers). `game/world/scatter-spec.ts` maps per-biome values onto the layout's zones (`ScatterZoned`: a default plus one value per zone, blended like the ground weights). Kalaghat: banj oak low, chir pine on the middle slopes, deodar higher and in a sacred grove round the Bhairav Mandir (a `grove` biome zone, ×20 deodar). Measured (M4 Pro, browser workers): the spawn area's 74 chunks hold ~37k instances; scatter adds 4.1 ms per chunk on average to the worker's job (the first job per worker 25–33 ms: it builds the Poisson tiles). Debug: `__DS__.state().streaming.scatter` (`chunks`, `instances`, `msMax`, `msMean`).
- **Roads** (P5.1, `game/world/roads.ts`, `road-meshes.ts`, `WorldRoads.tsx`, `content/tuning/roads.ts`): `planRoads(world)` lays a ribbon (`engine/procgen/ribbon.ts`) along each compiled road centerline (`terrain.roads`) whose kind has a look: the paved width with a 0.6 m margin for the broken edge, a 2.5% cross-fall to a crown, 3 cm above the graded carriageway (which the terrain holds flat at the road's height), cut into one piece per chunk per kind. Clips: a road stops 1 m inside the paved edge of a road laid before it (junctions), and leaves a gap where the ground under its paved corners falls more than 5 cm below it (the iron bridge, P10). Milestones every 200 m on the highway's right verge (a yellow-capped kilometre stone every fifth), and black-and-white kerb blocks round curves tighter than 45 m on the highway and the service road. Ribbon meshes are made when their chunk first shows (hub `apply`) and hidden on unload; milestones and kerbs are three instanced meshes for the whole valley; milestones get static cuboid colliders (created once, removed only on unmount). Measured: 89 pieces, 5 milestones, 364 kerb blocks, planned in 13–33 ms; every paved vertex within ±6 cm of the graded ground plus its lift (unit test on the real layout). Footsteps on a paved carriageway hear the look's surface (`terrain-surface.ts`, via `terrain.features`). Debug: `__DS__.state().roads`, `__DS__.roads.{stats, milestones, visible}`.
- **World bounds** (P4.8, `game/world/WorldBounds.tsx` + `bounds.ts`, `content/tuning/bounds.ts`): soft: a `FogExp2` (the level's background colour; density 0.0041/m ≈ 81% fog at the 320 m load edge, so streaming edges fade out; temporary until P7) ramping quadratically to 0.03/m over the last 140 m inside the playable edge; the 0–1 edge factor (`BoundsState.edge`) is for P9's radio static. Hard: four invisible cuboid walls just outside the playable square (±950 m, 1.2 km tall), plus the steep rim. Recovery: feet more than 6 m outside the square or 8 m under the terrain emit `player:out-of-bounds`, and the player teleports to the last safe spot (recorded every 0.5 s while within 1.5 m of the ground and 2 m inside the edge; the spawn before the first). Debug: `__DS__.state().bounds` (edge, insideM, fogDensity, lastSafe, recoveries).
- **Terrain meshes** (P4.5, `game/world/terrain-meshes.ts`): one `Mesh` per chunk under a `terrain` group, positioned at the chunk corner with a static matrix, geometry straight from the worker's arrays (`position`, `normal`, `ground` as a normalized `unorm8x4`, `Uint16` index), bounds from the data's height range and skirt (no recompute), replaced in place on a LOD change (old geometry disposed), frustum-culled by three. All chunks share one TSL material (`terrain-material.ts`): until P4.7, flat `LOOKS.ground` colours blended by the ground weights, rock on slopes (1 − n.y from 0.22 to 0.42); a per-object `uniform().onObjectUpdate` reads `mesh.userData.lod` for the debug LOD tint (`__DS__.terrain.lodTint`, `wireframe`, the Terrain panel folder). Receives shadows, casts none. Measured at High (M4 Pro, 1280×800): ~95–105 chunks, ~180–190k triangles loaded, 35–50 draw calls and 70–90k triangles after culling, 100 fps (p95 ≈ 10.9 ms) on both backends, main-thread build ≤ 0.2 ms per chunk.
- **Measured on the perf route** (P4.9, `pnpm test:perf`, §19; M4 Pro, High, 1920×1080, 60 Hz; the player flown 3.06 km along the highway, the chowk and the ridge service road at 15 m/s, about three times sprint speed, in 205 s): **every frame on the 60 Hz vsync on both backends** (frame times from frame begin times: max 16.8 ms, paired p95 16.7 ms); the start (Click to begin plus 3 s of play, cold shader cache): WebGPU on vsync throughout, WebGL one missed vsync (33.3 ms) right after the click. Scheduler time: JS systems p95 0.3–0.4 ms (max 2.6), streaming p95 0.1 ms (max 1.3), render submission p95 0.7–2.1 ms (max 4.4). At most 121 active chunks, and after culling 52 draw calls and 111k triangles (p95 46 and 89k). The player never waited for a collider. Phase timings are 0.1 ms-coarse (`performance.now()` without cross-origin isolation). With Playwright's tracing on, about one run in four had a ~95 ms stall outside the page, so the perf config turns it off (PROGRESS, Known Issues).

### 10.3 Generation (pure, deterministic)
```ts
// engine/procgen + game/world: same code runs in the worker and in tests
sampleHeight(x, z, world: WorldDef): number                  // base fbm hills + bowl + river valley + POI flatten masks + road carving
generateChunk(seed, cx, cz, world: WorldDef, lod): ChunkData  // positions, normals, splat weights, scatter placements
```
Authored inputs come from `content/world/`: POI anchors (position, radius, flatten height, rotation), road splines, river path, biome rules, exclusion zones. **No randomness without a seeded RNG.**

`engine/procgen` (P3.5a; public API in its `index.ts`, worker-safe):
- **RNG:** `createRng(...seed)` (sfc32 seeded through a string/number hash; `next`, `range`, `int`, `chance`, `pick`, `normal`) and `rng.fork(...label)`: an independent stream from the root seed and a label, not from the parent's position, so `createRng(worldSeed).fork('chunk', cx, cz)` gives a chunk the same numbers however much else has run. `hashSeed(...parts)` for keys.
- **Noise:** `createSimplex2/3(...seed)` (simplex-noise, seeded), `fbm2/3` ([-1, 1], normalized octaves), `ridged2` ([0, 1]), `warp2` (domain warp into an `out` vector). Options objects are read, never copied: hoist them out of loops.
- **Poisson disk:** `poissonDisk(rng, { width, height, radius, accept? })` → interleaved `Float32Array` (Bridson; `accept` is a density mask).
- **Geometry:** `GeometryData` (typed arrays, transferable) from `uvBox`, `chamferBox` ("bevel-lite": 45° edge chamfers, flat-shaded), `cylinder` (tapered, base on the origin), `extrude` (x–z footprint up the y axis, either winding), `transformGeometry`, `mergeGeometry`; UVs are world-scale (1 unit per `uvScaleM`, default 1 m) and box-projected, so texture sets tile at `repeat = 1 / sizeM`. `toBufferGeometry` wraps it for three on the main thread.
- **LOD:** `selectLod(distance, thresholds, current, hysteresisM)` (pure, for instancing and chunk rings) and `createLod(levels, distances)` (a three `LOD`, e.g. over a model's `LOD0…n`).
- **Ribbons** (P5.1, `ribbon.ts`): `createRibbonBuilder(grid).add(line, heights, options)` builds strips of cross-sections along dense centerlines (crown, lift, margins, a `keep(i)` clip per strip) and `build()` returns one transferable piece per chunk (strips go to the chunk holding their midpoint), with `uv` = (metres across, positive to the right; metres along) and `edge` = metres inside the paved edge.
- **Poisson tiles** (P5.2): `poissonDisk({ …, wrap: true })` samples a torus (distances wrap), so one tile repeats seamlessly; scatter shifts and mirrors it per chunk.
- **Periodic noise** (P5.1, `periodic-noise.ts`): tileable 2D gradient noise for baked noise textures.
- **Terrain features** (P5.1): `terrain.features(x, z, out)` fills the distance to each road's and channel's centerline (∞ beyond their influence), for scatter masks and surfaces underfoot.
- **Splines** (P4.2): `catmullRom(points, spacingM)` samples a centripetal Catmull-Rom spline (α 0.5: no cusps or self-intersections within a segment) into a dense `Polyline` (`x`, `z`, arc length `s`, control position `u`); `nearestOnPolyline` for tools and tests. `segment-grid.ts` indexes line segments in a uniform grid (CSR) for per-vertex "nearest segment of each feature" queries.
- **Terrain** (P4.2): `createTerrain(spec: TerrainSpec) → Terrain` with `height(x, z)`, `sample(x, z, out)` (height + 4 normalized ground weights), `naturalHeight`, `padHeights` and the compiled `roads`/`channels` (dense centerlines with road heights and river beds, for road meshes and water later). Generic: the spec is plain data (bowl, noise layers, calm zones, ridges, terraces, pads, roads, channels, ground zones), so a worker builds the identical terrain from a posted spec. Composition order: **natural** (superellipse bowl with per-direction rim heights, warped hills, ridged mountains on the rim, damped in calm zones, shifted so the datum is 0, valley hollows filled to `floorM`, ridges by a smooth max that fades out before its edge, then detail noise) → **terraces** (quantized steps in their zones) → **pads** (smooth flatten, in list order; a null height means the natural height at the centre) → **roads** (the carriageway and verges at the road's height; cuttings and embankments held inside a cone of `embankment.slope`, up to `maxM` out; the first road whose core holds a point owns it) → **channels** (flat bed, walls steepening with `wallCurve`, rough with the mountain noise; last, so the river runs under a bridge instead of being dammed by the road). Road heights are compiled once: the natural ground sampled every 2 m, box-smoothed (`gradeSmoothingM`), pins (pads the road crosses, junctions with earlier roads, authored `y`) met exactly with their offsets spread linearly between pins, then held to `maxGrade` (clamped into the band the pins allow, then the mean of a forward and a backward slope limit). River beds: the authored profile, kept `depthM` below the lowest ground across the channel, never rising downstream. About 0.8 µs per `sample` on the M4 Pro.
- **World layout → spec:** `content/world/layout.ts` (`KALAGHAT`, `WorldLayoutSchema` in `content/schemas/world.schema.ts`) is the authored data; `game/world/terrain-spec.ts` (`terrainSpecOf(world, seed?)`) maps it to the engine spec (POI pads, roads with the verge ground, the river, terrace zones, biome ground mixes as weights in `GROUND_MATERIALS` order: grass, forest floor, mud, gravel; rock comes from slope in the material).
- **Preview** (`pnpm world:preview [--seed n] [--size px] [--region x0,z0,x1,z1] [--contour m] [--labels m] [--ground file] [--out file]`, `scripts/world/preview.ts`): loads the same modules through Vite's module runner and writes shaded relief with contours, roads, river, pads and the chunk grid (`docs/images/world-preview.png`), plus cut/fill per POI and the steepest grade per road. `--labels` prints natural heights on a grid for routing roads.

### 10.4 POIs and buildings
POI prefabs are data (`content/pois/*.ts`): building kit pieces, props, lights, interactables, hide spots, spawn markers, audio zones, triggers. The POI builder instantiates them through batched or instanced meshes and simplified colliders. A POI has two LODs: an exterior shell (far) and full detail with interiors (within ~120 m).

### 10.5 World state persistence
Every interactable or mutable thing has a **stable EntityId** (`poi:haveli/door:prayer-room`, `item:bazaar/cell-03`). The world-deltas store records changes (picked, opened, placed, burned) keyed by EntityId. Builders apply deltas when instantiating chunks and POIs.

### 10.6 Test levels (P2.2)
Hand-built levels (`?level=<id>`, `content/levels/`; the greybox was the default until the open world, `level:world`, took over at the end of P4) are data validated by `LevelSchema` at module load: solids (`box`, `ramp` wedges, `stairs`, `hills` heightfields), dynamic `crates`, a per-surface greybox `palette`, moonlight and named `markers` (feet positions for tests). `game/level/geometry.ts` turns them into plain numbers shared by the meshes and the colliders (stairs expand to solid boxes, ramps to convex wedges, hills to one height grid in Rapier's column-major order, rows along z, verified by ray casts against the mesh). Static geometry merges into **one mesh per surface** with a TSL world-space grid material (`engine/render/tsl/grid.ts`). Colliders are created straight on the Rapier world (`buildLevelColliders`, no React component per collider), each remembering its surface by handle. `__DS__.level` → `{ id, markers, castDown(x, z) → { y, surface } }`.
A level may set `showcase`: `assets` (`?level=assets`, P3.4: every registry model and texture set in a row, `game/level/AssetGallery.tsx`) or `materials` (`?level=materials`, P3.5b: one ball per TSL node, `game/level/MaterialBalls.tsx`). Levels share the greybox palette (`GREYBOX_PALETTE`).

## 11. Game flow
State machine in `game/stores/flow.ts`:
`boot → title ⇄ settings → loading → playing ⇄ paused → dead → loading → playing … → ending → credits → title`.
Transitions are explicit functions with guards (e.g. you can't pause while dead). Scheduler systems check `flow.state` (most only run in `playing`).
Implemented in P1.5 as a pure table in `game/stores/flow.ts` (`transition(flow, action) → Flow | null`) wrapped by `createFlowStore()` (`send(action) → boolean`; refused actions are logged at debug and change nothing):

| Action | From → to |
|---|---|
| `bootComplete` | boot → title |
| `openSettings` / `closeSettings` | title or paused → settings → back where it was opened (`settingsReturn`) |
| `startGame` · `loadComplete` | title → loading → playing |
| `pause` · `resume` | playing ⇄ paused |
| `die` · `retry` | playing → dead → loading |
| `quitToTitle` | paused or dead → title |
| `reachEnding` · `endingComplete` · `creditsComplete` | playing → ending → credits → title |
| `showCredits` | title → credits |

`isSimulating(state)` (only `playing`) drives `scheduler.paused`; `isInGame(flow)` (loading through ending, plus settings opened from pause) decides whether the game scene stays mounted. A fatal error is not a flow state: the fatal screen replaces the whole app.
**Pause and pointer lock** (`app/pause-controls.ts`, P1.9): losing pointer lock while playing pauses (that's how a real Esc arrives: the browser eats the keydown while locked). Esc while unlocked pauses; Esc while paused resumes and re-requests the lock. Esc within 250 ms of an unlock is ignored, in case a browser delivers the keydown too. Leaving `playing` for any reason calls `exitPointerLock()` so menus get a cursor (headless Chromium grants the lock but a synthetic Esc doesn't release it, which hid this). Clicking the canvas while playing and unlocked re-requests the lock. Lock requests are best-effort (refusals are logged at debug).

## 12. Physics
- Rapier world, gravity −9.81. **Collision groups** (`engine/physics/groups.ts`, P2.2): `WORLD_STATIC`, `WORLD_DYNAMIC`, `PLAYER`, `CREATURE`, `INTERACTABLE`, `TRIGGER`, `RAYCAST_ONLY`. `collisionGroups(memberships, filter)` packs Rapier's 32-bit value (memberships high 16 bits, filter low 16); `COLLISION.{worldStatic, worldDynamic, player, creature, interactable, trigger, raycastOnly}` are the presets; `queryGroups(hit)` builds a ray/shape query filter. Two colliders interact only when each one's filter holds a group of the other, so `RAYCAST_ONLY` (filter "all") is hit by queries but never by bodies.
- **Stepping** (verified P2.2): 60 steps per simulated second with the loop at 100, 30 and 24 FPS on both backends (`tests/e2e/physics.spec.ts`, `__DS__.frameLimit`). Below about 16 FPS the 4-substep cap drops the excess (`droppedS`), by design. `__DS__.state().physics` → `{ steps, simulatedS, colliders }`.
- **Colliders we create ourselves** (`engine/physics/rapier.ts`): Rapier types come from `RapierContext` (`@dimforge/rapier3d-compat` is only transitive). @react-three/rapier frees its world *before* child effects clean up and its proxy then lazily makes a new one, so removal goes through `removeColliders(world, colliders)`, which only removes colliders the current world still holds.
- **Player KCC** (P2.3, `game/player/body.ts`): a kinematic position-based body with a capsule (`COLLISION.player`), Rapier's `KinematicCharacterController` with skin 0.02 m, up +y, climb and slide limit 46°, autostep 0.35 m (min width 0.2 m, not onto dynamic bodies), sliding, impulses to dynamic bodies (mass 75 kg), and **Rapier's snap-to-ground off** (ADR-0011). Crouch resizes the capsule in place (`setHalfHeight` + `setTranslationWrtParent`, feet fixed); standing up first tests a standing capsule at the feet (`intersectionWithShape`, 2 cm thinner and lifted 5 cm, so walls and the floor don't count). Behaviour established with headless repros against Rapier 0.19.2's source, then locked in by `controller.rapier.test.ts`:
  - **Grounded moves are purely horizontal.** Any downward component (even 0.1 mm) makes the KCC pop 1–10 mm and lose up to 15% of a step's distance a few times a second on flat ground; 1 cm also defeats autostep on single ledges. Rapier's own snap only engages on downward moves, so the controller **snaps itself** (P2.5): after a grounded move that didn't go up, `groundGap()` casts the stance's capsule down (target distance = skin, up to 0.4 m) and closes gaps over 2 mm; no hit means a fall. A move that went up (autostep, slopes) stays grounded.
  - Rapier counts the character grounded up to skin + 5 cm above a surface, so airborne landings are detected early and the next grounded step's snap settles them. The landing step often has no ground contact, so the surface comes from `groundBelow()` (a short ray) there.
  - **A capsule climbs a step over several frames**, riding up the step's edge after each autostep (a smooth ~1.4 cm/frame ramp at walk speed). Clipping the velocity on every wall-like contact stalls on stairs, so only contacts above the step height (`witness1.y > feet + step + skin`) clip it. Slopes slow the climb horizontally by cos²θ (Rapier projects the move onto the slope).
  - **Place at surface + skin** (`placePlayer(…, liftM)`): starting inside the skin, Rapier pushes the capsule out at about 0.1 mm per step.
  - `computedGrounded()` is ignored while rising (the first jump step still touches the floor).
- **Collider debug view** (`engine/physics/ColliderDebug.tsx`, `?debug`): Rapier's wireframes from `world.debugRender()` copied into reused, growable buffers at 20 Hz in `lateUpdate` (so it refreshes while paused). Off by default; the Physics panel folder or `__DS__.colliders(true)` turns it on. Not `<Physics debug>`, which builds a new geometry every frame.
- **Terrain** (P4.6, `game/world/terrain-colliders.ts`): a Rapier heightfield per chunk within the streamer's collider radius (128 m), from the chunk's LOD-0 heights (`colliderHeights`, column-major, rows along z), centred on the chunk, `FIX_INTERNAL_EDGES`, `COLLISION.worldStatic`, created and removed with streaming (a chunk keeps its collider across LOD changes). Same grid and cell diagonal as the LOD-0 mesh (`terrain-colliders.rapier.test.ts` ray-casts vertices and cell centres). Surfaces are positional: `SurfaceMap.set(handle, (x, z) => SurfaceId)` (`terrain-surface.ts`: rock past the middle of `TERRAIN_TUNING.rockSlope`, else the dominant ground material's surface from `layout.surfaces`, with a one-entry cache), so `surfaces.get(handle, x, z)` at the feet. **Pooled, never removed in play:** Rapier 0.19.2 corrupts its state when colliders are removed while the world runs (`physics.step` panics with "unreachable" or a stack overflow a few steps later; bisected in P4.7: removing nothing made 24/24 runs pass, removing panicked in about half), so a dropped chunk's collider is parked 10 km below the world (one slot each) and the next chunk takes it back with `setShape(new Heightfield(…))` + `setTranslation`; only unmount removes them. Recheck when Rapier is upgraded (0.19.3+, pinned by @react-three/rapier 2.2.0). **Ground hold:** the controller asks a `GroundGate` (`game/world/ground-gate.ts`, owned by GameRoot; the terrain installs `colliders.covers`) whether the chunk under the feet has its collider; if not, the player stays put at rest (`sim.held`, in `__DS__.state().player`) until it does. Verified headless over a ten-minute walk on streamed colliders (`terrain-walk.rapier.test.ts`: 1.6 km, never below the surface, ≤ 28 colliders) and in the browser (`tests/e2e/terrain.spec.ts`; `__DS__.terrain.streaming(false)` pauses streaming to observe the hold). **Buildings:** simplified cuboid/convex/trimesh collision meshes authored with prefabs. **Trees/rocks:** capsules or cuboids for the inner ring only.
- **Queries:** interaction ray (2.2 m), AI line of sight, audio occlusion. A per-frame ray budget (e.g. ≤64 rays) is shared through `engine/physics/queries.ts`, which batches and prioritizes them.

## 13. Player and input
- `engine/input` (P2.1): `createInput({ actions, bindings, tuning, look })` maps devices onto named actions. Keyboard (`KeyboardEvent.code`, so layout-independent), mouse buttons, movement and wheel (counted only while `document.pointerLockElement` is set; movement is the raw `movementX/Y` delta), and one gamepad (standard mapping, radial stick deadzone, look response curve; `getGamepads()` isn't called until a pad connects). Codes are strings (`key:KeyW`, `mouse:0`, `wheel:up`, `pad:lt`; `engine/input/codes.ts`), so bindings serialize as they are.
  - `poll(dtS)` runs in the `input` phase (`createInputSystem`, id `input.poll`, also while paused) and computes per-action `pressed` / `held` / `released` / `value`. Device events only set raw state; a press and release between two polls still gives one frame of `held`, so quick taps and wheel notches (100 px each, trackpad deltas accumulate) are never lost. Allocation-free per frame. Window blur releases everything.
  - `look` {x, y} is this frame's look change in radians (+x right, +y up): mouse px × `mouseRadPerPx` plus right stick × `padLookRadPerS` × dt, times the sensitivity, with invert Y and optional two-frame mouse smoothing. `leftStick` {x, y} is the deadzoned move stick (+y forward). Tuning: `content/tuning/input.ts`.
  - Under pointer lock, bound keys `preventDefault()` (Space, Tab). Ctrl+W and similar can't be prevented, so no default binding uses Ctrl.
- **Actions** (`content/input/bindings.ts`): `moveForward/Back/Left/Right`, `sprint`, `crouch`, `jump`, `interact`, `flashlight`, `focusBeam`, `radio`, `tuneUp/Down`, `antenna`, `coverEars`, `inventory`, `map`, `watch`, `leanLeft/Right`. The move axes are composed from the four move actions plus `leftStick` (P2.3). Esc is not an action: the browser reserves it for leaving pointer lock, and `app/pause-controls.ts` handles pause. Defaults: WASD/arrows, Shift sprint, **C crouch**, Space jump, **LMB interact** (Q/E are lean), F flashlight, RMB focus beam, X radio, wheel tune, R antenna, **V cover ears**, Tab/I inventory, M map, T watch, Q/E lean, plus a gamepad layout.
- **Rebinding:** the settings store keeps only the overrides (`settings.bindings`, per action; see §7); `resolveBindings(actions, defaults, overrides)` builds the effective map, and `useGameInput` (`game/input/`) re-applies bindings and look settings on every settings change.
- `game/player` (P2.3): `Player.tsx` (inside `<Physics>`) owns the hot `PlayerSim` (`player-sim.ts`: feet and previous feet, horizontal velocity and vy, yaw/pitch, move intent, stance, sprint, grounded, jump timers, ground collider, per-step `jumped` / `landedSpeedMps`), the Rapier body and three systems:
  - `player.intent` (`preUpdate`, per frame): yaw/pitch from `input.look` (pitch ±85°), the move vector (keys + left stick, unit disk), sprint and crouch hold/toggle (`settings.controls`; defaults: crouch toggles, sprint is held), and the jump buffer. Presses are latched here because `fixed` may run zero steps in a frame; toggled crouch is cancelled by sprint or jump.
  - `player.controller` (`fixed`, order −10, before `physics.step`): stance (instant crouch, stand when there's headroom), sprint gate (standing, forward ≥ 0.5), acceleration toward the wished velocity (`movement.ts`: accel 9 / brake 12 m/s², air control 0.25 steering only), coyote 0.1 s and buffer 0.1 s, exact constant-gravity fall, one KCC move, then contacts: ground (normal within 46°) records the collider, ceilings stop rising, walls above step height clip the velocity.
  - `player.camera` (`update`, P2.5, `camera-rig.system.ts` + pure `camera.ts`, tuning `content/tuning/camera.ts`): eye = feet interpolated with `ctx.alpha` + an eye height that blends between stances (0.09 s); head-bob from `sim.stepPhase` (interpolated; lowest at each footfall, one sway and roll per two steps, size by ground speed, faded in/out over 0.12 s); a landing dip on an exactly integrated critically damped spring (kicked by `player:landed`, 1.8 cm per m/s, max 14 cm); lean (Q/E, ±12° about a pivot 0.2 m above the feet, ~30 cm of eye travel) limited by a head-sized sphere cast toward the lean side; sprint FOV +4° over `settings.fovDeg`. Reduce Motion: no bob or roll, landing dip ×0.4, FOV kick ×0.5. Rotation YXZ (yaw, pitch, roll). Verified smooth (constant eye speed every frame) at 30/60/120/144 FPS headless and at 30 FPS and native in the browser.
  - **Stride:** the controller advances `sim.stepPhase` by distance over stride length while grounded (`strideM`: crouch 0.45, walk 0.7, sprint 1.55 m, blended by speed): ~2.3 steps/s walking, ~3.4 sprinting. Head-bob and footsteps share it: each whole number crossed is a footfall (`footfallsBetween`), emitted as `player:footstep` with the surface underfoot, at the bob's lowest point. Stairs give fewer steps per second (stride counts horizontal distance).
  - Pure math lives in `movement.ts` (unit tests); the real controller runs headless against the greybox in `controller.rapier.test.ts` (stairs, ledges, ramps, tunnel, slopes without jitter, jump apex, wall sliding).
  - `player.noise` (`update`, P2.4): `sim.noiseRadiusM` = max(footfall noise × surface, exhausted breathing 6 m); footfalls scale with the actual ground speed (`groundSpeedMps`, so walls don't make noise): crouch 1.5 m at crouch speed, walk 4 m at walk speed, up to sprint 16 m (`noise.ts`). Sent as `noise:emitted` pulses; landings add 8 m × (impact / jump-landing speed), capped at 1.5×, none under 2 m/s. Tuning: `content/tuning/noise.ts` (GDD §7.4, including surface multipliers and the rain mask that P7 will apply).
  - **Stamina** (P2.4, `stamina.ts`, in the controller step): 100, sprint drains 14/s, regen 9/s after 1.2 s, exhausted below 10 until 35; sprinting needs stamina and no exhaustion.
  - **Surface underfoot:** colliders register their surface in a per-game `SurfaceMap` (`game/world/surface-map.ts`; the level does now, terrain and POIs later). The controller takes the ground contact's collider, or a short ray when Rapier counts it grounded without a contact (up to skin + 5 cm above the floor, e.g. the landing step), and sets `sim.surface`.
  - **Flashlight** (P2.7, `FlashlightRig.tsx` + `flashlight.system.ts` (`update`, order 10, after the camera) + pure `flashlight.ts`, tuning `content/tuning/flashlight.ts`, GDD §7.2): a three `SpotLight` (decay 2, 220 cd, 3000 K) placed in the right hand below the eye; it aims where the view looks, lagging behind turns on a critically damped spring on the yaw/pitch offset and swaying with the steps plus a slow idle drift. The cone holds the 28° beam (12° focused) and a dim spill (light cone = beam × 1.7, cookie-shaped). The light stays in the scene with intensity 0 when off: changing the scene's light set recompiles every lit material. It casts shadows on tiers with `localShadowLights > 0` (Medium up), 1K map. Battery: 6 min per cell, focus drains 3×; below 15% it dims to 55% and drops out at random 18 Hz slots (more often as it empties), a pure function of time; photosensitivity mode uses 3 Hz, 60%-deep dropouts (at most 1.5 flashes a second). Shake: 3 presses within 1 s on a low cell (charge in (0, 15%)) forces it on at full beam for 6 s, once per 30 s; further presses within 1 s are ignored, so mashing leaves it lit.
  - **Cookie** (`flashlight-cookie.ts`): three r186's `SpotLightNode` multiplies the beam by `light.colorNode(lightCoord)` (the light-projected coordinate; xy in [0, 1] across the cone) on both backends, with or without shadows (the projection matrix is kept updated either way). It must be a TSL `Fn`: the lights' cache key calls `colorNode.getCacheKey()` (a plain function crashed the render). `colorNode` isn't in @types/three's SpotLight, so `setLightCookie` widens the type.
  - Hiding comes later.
- **Test injection** (P2.1): `__DS__.input.press(action)` (a one-frame tap), `hold(action)`, `release(action)`, `releaseAll()`, `look(xRad, yRad)` feed the action layer directly, ORed with the devices; an unknown action throws. `__DS__.state().input` → `{ held: ActionId[], look: {x, y} }`.

## 14. Interaction, items, inventory
- `Interactable` component and registry: `{ entityId, kind: 'pickup' | 'use' | 'open' | 'read' | 'examine' | 'hide' | 'tune', prompt, holdTime?, condition?, onInteract }`.
- Focus: a center-screen ray → nearest interactable within 2.2 m and 15° → prompt.
- Items: `content/items/*.ts` (zod `ItemDef`). The inventory model is pure TS with unit tests; its store syncs for the UI; the SaveSlice persists it.
- Documents: `content/documents/*.ts` (Devanagari + English, style, attached tale/flag).

## 15. AI
```
Creature = Body (R3F, animation) + Locomotion (path follow + steering) + Perception (sight/hearing/light/scent)
         + Blackboard (memory) + Brain (HFSM, typed states) + Tuning (content)
```
- **Tick rates:** perception at 10 Hz, staggered across creatures; brain at 5–10 Hz; locomotion and animation every frame.
- **AI LOD:** *Near* (≤60 m: full), *Far* (60–250 m: abstract movement on a coarse waypoint graph, no physics), *Dormant* (despawned; Director-tracked).
- **Navigation:** a tiled navmesh (one tile per chunk) built in `navmesh.worker` from chunk collision geometry; tiles are added and removed with streaming; off-mesh links for doors and ladders.
- **Perception inputs:** player light level (flashlight on, nearby lights, moon), noise events (`noise:emitted`, attenuated by distance and occlusion), line of sight from the shared ray budget, and the scent trail (Pishach).
- **Director** (`game/ai/director`): reads tension inputs and issues requests (`spawn`, `reposition`, `scare`, `retreat`) to the creature manager and scare system. It never moves creatures itself.

## 16. Audio
```
AudioContext ─ master (compressor + limiter) ─┬─ music
                                              ├─ ambience (beds, one-shots)
                                              ├─ sfx (spatial voices pool, max 32, priority stealing)
                                              ├─ voice (VO, radio DSP chain)
                                              └─ ui
```
- Unlock on the first user gesture; suspend when paused or the tab is hidden.
- **Spatial:** `PannerNode` (HRTF) per voice, listener bound to the camera; occlusion lowpass from budgeted rays; distance models from content.
- **Reverb zones:** `ConvolverNode` with procedurally generated or CC0 impulse responses; crossfade between zones.
- **Procedural:** AudioWorklets for noise (rain, wind, radio static) and drones; the heartbeat synth is driven by fear BPM.
- **Radio DSP chain:** bandpass 300–3400 Hz → waveshaper → noise mix by signal strength → fades and heterodyne whistles.
- **Formats:** see ASSETS.md (container decided in P9 after a cross-browser `decodeAudioData` test).

## 17. Save system
```ts
// engine/save/types.ts
export interface SaveSlice<T> {
  readonly key: string;                 // 'player', 'inventory', 'world', 'clock', 'narrative', 'ai'
  readonly version: number;             // bump on shape change
  readonly schema: z.ZodType<T>;
  serialize(): T;                       // snapshot current state
  deserialize(data: T): void;           // apply (called after migrations + validation)
  migrations?: Record<number, (old: unknown) => unknown>;  // from vN to vN+1
}
// SaveFile = { format: 'dead-signal-save', gameVersion, savedAt, slot, thumbnail?, slices: Record<key, { v: number; data: unknown }> }
```
- `SaveManager` registers slices, writes to IndexedDB (`idb-keyval`, keys `ds:save:<slot>`), and on load validates and migrates each slice. A failure quarantines the save to `ds:quarantine:<ts>` and shows a friendly message; the game never deletes data.
- Settings are stored separately (`ds:settings`), loaded at boot.
- Triggers: shrine saves (manual slots 1–3), autosave on chapter transitions and after broadcasts.

## 18. Assets at runtime
Implemented in P3.4 (`engine/assets`, public API in its `index.ts`):
- **Registry:** `pnpm assets:build` writes `src/generated/assets.ts` (`ASSETS`, `AssetId`). The engine can't import `generated` (§4), so `createAssetRegistry(table, baseUrl)` takes it from the game and types it with `AssetRecord` (a union matching the generated shape): texture `{ maps: { albedo?, normal?, orm? }, sizeM?, gpuBytes }`, model `{ url, lodTris, gpuBytes }`, hdri `{ url, gpuBytes }`, audio `{ url, loop }`, each with `group` and `bytes`. URLs are relative to the site base.
- **Loaders** (`createThreeLoaders(renderer, transcoderPath?)`): GLTFLoader + `MeshoptDecoder` + `KTX2Loader.detectSupport(renderer)` (it must run after `renderer.init()`, so the system is created inside the Canvas). The Basis transcoder is the one three's KTX2Loader references with `new URL(…, import.meta.url)`: Vite serves it from `node_modules` in dev and emits it content-hashed into `dist/assets/` (verified in P3.4), so nothing is copied and it always matches the three version. HDRIs come back with equirect mapping; audio as raw bytes for P9. Models built with a LOD chain expose `lods` (the `LOD0…n` children); `instantiateModel` clones a placeable copy sharing geometry, materials and textures.
- **Cache** (`createRefCache`): `acquire` loads once and shares; `release` at zero refs starts a grace period (`ASSET_TUNING.graceMs`, 10 s) before disposal, and re-acquiring cancels it; a load nobody holds is aborted when its grace ends and disposed on arrival; failed loads are forgotten (a failed acquire holds no ref). `clear()` disposes everything (unmount); refs it dropped can still be released once each without error, because on an unmount the provider disposes the cache before its children's cleanups release their refs (P4.7: a fatal-screen unmount turned those releases into more fatal errors). A release nobody acquired still throws.
- **System** (`createAssetSystem`): typed `acquireTextureSet/Model/Hdri`, `release`, and `preloadGroup(group, onProgress)` → a handle that holds the group until `release()`; progress is weighted by download bytes. Texture sets get repeat wrapping and `ASSET_TUNING.anisotropy`. `stats()` reports entries, refs, idle and the registry's GPU estimate of what's loaded.
- **Preload groups:** `boot`, `title`, `world-core`, `dev` (viewer only) and one per POI; chunk-level assets stream with chunks (P4+), and the world's groups join the loading steps when the world uses them.
- **Game wiring:** `game/assets/AssetProvider` (inside the Canvas, after the renderer exists) creates the system and disposes it on unmount; `useModel(id)` / `useTextureSet(id)` hold a ref while mounted and return `null` until loaded (they don't suspend). R3F must not dispose cached resources: place models with `<primitive object={instantiateModel(m)} dispose={null} />`.
- **Materials:** `engine/render/tsl/texture-set.ts` turns a set into TSL nodes or a `MeshStandardNodeMaterial` (ORM → ao/roughness/metalness). Tiling and the KTX2 orientation fix (`flipV`, on by default for our bottom-left-origin geometry; off for glTF) are in the node graph, so shared textures are never mutated.
- **HDRIs:** `acquireHdri` returns the RGBA16F equirect as KTX2Loader made it (nearest filtering) for `scene.environment`. In three r186 a linear `magFilter` on that DataTexture breaks PMREM's equirect pass (lighting comes out red-only, both backends; found in P3.8), so a background uses `displayCopy(texture)`: a bilinear clone sharing the image data, disposed by its owner.
- **Debug:** `__DS__.state().assets` (stats), `__DS__.assets.{ids, stats, preload(group)}`.
- **Asset viewer** (`?level=assets`, P3.4/P3.8): every model and texture set in a row (`AssetGallery`, layout in `gallery-layout.ts`); `AssetViewer` adds a night HDRI as environment and background, and a debug turntable camera that circles the focused exhibit (it becomes R3F's default camera; the post pipeline follows it). Controls: the debug panel's Viewer folder (asset, environment, orbit, next/prev) and `__DS__.viewer.{ids, environments, focus, next, prev, environment, orbit, state}`; `__DS__.state().viewer`; the `?debug` overlay names the focused (orbit) or nearest exhibit with its credits line from `public/credits.json`.
- **Default-camera rule:** a component that drives a specific camera captures it at mount (`const [camera] = useState(useThree((s) => s.camera))`: Player, FlashlightRig, Warmup) instead of following R3F's default, so a temporary camera (the viewer's orbit, later cutscenes) doesn't respawn the player or re-run the warm-up. Only the render path (PostRenderer) follows the default camera.

## 19. Debug, testing and observability
- **URL flags** (zod-validated in `engine/core/flags.ts`, P1.2): see CLAUDE.md. Invalid values are dropped with a `[flags]` warning, never thrown. `?debug` also lowers `log.level` to `debug`. `?debug` enables the stats-gl overlay, per-phase timings, leva panel (lazy), collider/navmesh/AI/chunk overlays, and console helpers.
- **`window.__DS__`** registry: `engine/debug/ds.ts` (P1.6). `main.tsx` calls `enableDebugHook()` when `import.meta.env.DEV`, `MODE === 'test'` or `?debug`; modules call `exposeDebug(name, value)` (a no-op when the hook is off) and the returned function removes the entry on dispose. Verified in P1.8: a production build without `?debug` has no `__DS__` and loads only the entry chunk.
- **Test builds:** Playwright's web server builds with `vite build --mode test --outDir dist-test`, so `__DS__` exists without `?debug` (and without the overlays) in E2E, and `dist/` stays the production build.
- **`state()`** (P1.9) merges providers registered with `exposeDebugState(key, getter)`: `flow` (App) and `sim` (`{ frame, elapsedS, paused }`, DebugTools); later phases add player, clock and weather. `crash('render' | 'system' | 'async')` (GameRoot) forces each fatal path for tests.
- **Added in P2.1–P2.5:** `input` (§13), `level` (§10.6), `colliders(on?)`, `frameLimit(fps | null)` (a debug frame limiter in `SchedulerDriver`, `engine/core/frame-limiter.ts`: skipped display frames draw nothing; also in the panel's Sim folder), `teleport(marker | [x, y, z], { yawDeg, pitchDeg })`, `state().player` (feet, speed, vy, grounded, stance, wantsCrouch, sprinting, stamina, exhausted, surface, noiseRadiusM, yaw/pitch), `state().noise` (`{ emitted, lastRadius }` for the player's noise events), `state().camera` (position, rollDeg, eyeM, bobY, dipM, lean, fovDeg), `state().footsteps` (`{ count, last: { surface, foot } }`), `state().flashlight` (on, charge, focused, boostS, cooldownS, level, intensityCd, coneDeg), `flashlight.setCharge(0..1)`, `state().hud` (`{ commits }`: the `?debug` HUD's React commits, for the ≤10 Hz contract; the HUD itself is `ui/debug/DebugHud.tsx`, top centre, `?debug` only), `settings.get()/update(patch)` (App; tests flip Reduce Motion and controls through the real update path), overlay lines (`registerOverlayLine(key, () => string)` in `engine/debug/overlay.ts`; the player adds stance, speed, stamina, noise and surface), noise rings (`?debug`: steady at the current radius, a pulse per event, drawn through walls), `state().physics`, `state().input`, and `state().sim.droppedS`.
- **Implemented entries (P1.8):** `ready` (false until the scene is playable), `version` (`<package version>+<short sha>`, Vite `define` `__APP_VERSION__`), `renderer()` → `{ backend, pixelRatio, width, height }`, `perf()` → `{ fps, frameMs, p95Ms, maxMs, drawCalls, triangles, samples }` over a 240-frame window (`engine/debug/frame-stats.ts`; draw calls and triangles are read right after the `render` phase, when three's `info` holds exactly that frame; three resets `info` at the start of every animation frame), `perfRecord.start(capacity?)` / `stop(seriesPhases?)` (P4.9, `engine/debug/perf-recorder.ts`: every frame of a run, up to 36,000 by default, with scheduler profiling on meanwhile; `stop` returns distributions (mean, p50, p95, p99, max) of the frame time (from each frame's begin time, `document.timeline.currentTime`), of the mean of each two consecutive frames (`framePairMs`: frame timestamps jitter ±1.5 ms around the display rate, a late one followed by an early one, which pairing cancels while a missed vsync still shows; the PRD frame-time budget applies to it), each phase (from the scheduler's unsmoothed `phaseLastMs`), the JS systems (all phases but `render`), draw calls and triangles, the count of frames over 50 ms, and per-frame series for the frame time and the phases asked for; `performance.now()` is coarsened to 0.1 ms without cross-origin isolation, so short phases read 0 or 0.1), `state()` → `{ frame, elapsedS, paused, …extra }`, `quality.tier()/set()`, `post.effects()/active()/toggle()/setExposure()/draw(on)` (`draw(false)` disables the `render.post` system: the loop keeps simulating at the display rate and the canvas keeps its last frame).
- **`?debug` overlay** (`engine/debug/DebugTools.tsx`, inside the Canvas): turns on scheduler profiling, lazy-loads stats-gl (FPS, CPU and GPU graphs; GPU needs `renderer.resolveTimestampsAsync('render')` each frame, which the stats system does), and a bottom-left text block refreshed at 4 Hz: fps/frame/p95/max/draw calls/triangles, substeps and dropped time, per-phase ms, the four slowest systems, and the last 5 log lines.
- **Debug panel bridge** (`engine/debug/panel.ts`): any module calls `registerDebugFolder(name, { label: control })` with `toggle | number | select | button` controls (get/set closures) and removes it on dispose. `mountDebugPanel()` (`?debug` only, from `main.tsx`) renders the registry with leva in **its own React root**, outside StrictMode: leva 0.10's folder toggle pins its height on StrictMode's second effect run and clips folders registered later. leva ships in a separate `DebugPanel` chunk (≈70 KB gzip) that normal sessions never download. Current folders: Quality (tier), Sim (frame limit), Post (exposure, one toggle per effect), Player (movement feel, live), Flashlight (on, charge, intensity, cone, penumbra, lag), Physics (collider wireframes).
- **`window.__DS__`** (dev, test and `?debug` only): `ready: boolean`, `version`, `renderer()`, `perf()` → `{ fps, frameMs, p95Ms, drawCalls, triangles, gpuMs? }`, `state()` (flow, chapter, time, weather, player pos), `teleport(target)`, `setTime(hhmm)`, `setWeather(id)`, `spawn(creatureId, at?)`, `give(itemId, n?)`, `setFlag(key, value)`, `input.press/hold/release(action)`, `skipTo(chapterId)`, `save(slot)`, `load(slot)`.
- **Unit tests** (Vitest): every pure module (math, rng, noise determinism, chunk scheduling, inventory, saves and migrations, HFSM, director pacing simulation, perception math, event bus, flags parser).
- **E2E** (Playwright): `smoke` (boot both renderers, no console errors, `__DS__.ready`), feature specs driven by `__DS__` (since the open world became the default level at the end of P4, every spec names its level: `level=greybox` for boot, smoke, movement, physics, player and perf, `level=world` for terrain; CI runners have no GPU and draw with SwiftShader, where the auto tier (Medium, with torch shadows) runs below 1 FPS, so `openGame` pins `?quality=low` on CI; specs that assert on simulation state also call `simulateOnlyOnCI(page)`, because even Low draws only a few FPS there and the substep cap would slow the simulation, so on CI they stop drawing; locally every spec draws on both backends at the auto tier), `perf-route` (P4.9, `tests/e2e/perf-route.spec.ts`, its own `playwright.perf.config.ts`, `pnpm test:perf`: one worker, 1920×1080, new-headless Chromium for both projects (the default headless shell draws WebGL with SwiftShader on macOS), local only. It records the start (the click on Click to begin and 3 s of play, from a fresh browser profile with no shader cache), then flies the player along the highway, the chowk and the ridge service road (`__DS__.terrain.road(id)`: the compiled centerlines) at 15 m/s, teleporting every animation frame at ground level and looking 20 m ahead, and samples streaming once a second. It writes `test-results/perf.json` (one entry per renderer: GPU, commit, budgets, start, summary, samples, series) and fails on any frame over 50 ms (tracing is off: its screencast stalled frames), a paired-frame p95 over 18 ms, JS systems p95 over 4 ms, streaming p95 over 1.5 ms or max over 2 ms, draw calls or triangles over the High budget, or a held player), `story-skeleton` (debug skips through every chapter to each ending), and `soak` (P18).
- **Logging:** `engine/core/log.ts` (P1.4): `log.logger('ns').warn(msg, data?)` or `log.write(level, ns, msg, data?)`. Entries below `log.level` (default `info`) are discarded; entries at or above `log.consoleLevel` (default `info` in dev, `warn` in prod) are mirrored to the console. A ring buffer keeps the last 500 entries (`log.tail(n)`, `formatEntry()`) for the debug overlay and the fatal-error screen. `log` is a deliberate app-wide singleton. Source code calls `log`, never `console.*` directly. Entries allocate, so never log per frame.

## 20. Performance strategy
Instancing/BatchedMesh · LOD + impostors · frustum culling (per instance batch where cheap) · KTX2 + meshopt · shader pre-compilation · no allocations in hot paths (module scratch objects, pools) · worker offloading · throttled UI · AI LOD · light budgets · tiered post · perf E2E guarding budgets. Results are logged in `docs/PERF_LOG.md` (created in P8).

## 21. Recipes
**Add a system:** create `game/<area>/<name>.system.ts` exporting `create<Name>System(deps): System`. Register it in that area's `register<Area>Systems`. Unit-test its pure logic separately (`<name>.ts`). Document any new events in §8.
**Add an item:** add an `ItemDef` in `content/items/`, give it a strings entry and an icon (asset or procedural). If it has a use, implement the behaviour in `game/interaction/item-behaviours.ts`. Add a test for any combine rules.
**Add a POI:** define the prefab in `content/pois/<id>.ts`, add its anchor to `content/world/layout.ts` (flatten radius), list its assets in its preload group, place shrines and hide spots, then verify with `?spawn=poi:<id>&debug`.
**Add a creature:** add tuning in `content/creatures/<id>.ts`, the brain states in `game/ai/creatures/<id>/`, the body component, and spawner rules in the Director. Add an AI debug label, tests for state transitions (pure HFSM), and an E2E using `__DS__.spawn`.
**Add a scare:** add a `ScareDef` in `content/scares/` (class, requirements, cooldown, actions). It's selected automatically by the Director.
**Add an objective or flag:** use `content/quests/<chapter>.ts` and `content/flags.ts` (typed keys). Triggers go in POI data.
**Add a save slice:** implement `SaveSlice<T>` next to its store, register it in `game/save/register.ts`, add a round-trip test and, on a version bump, a migration test.
**Add a quality knob:** add it to `QualitySettings` plus the per-tier defaults in PRD §6.1, then wire it into the system, the settings UI and the docs.
