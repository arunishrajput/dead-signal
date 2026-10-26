# DEAD SIGNAL: Coding Conventions

Consistency matters more than any single preference: each future session reads code it didn't write. When this doc and existing code disagree, follow the doc and fix the code in the task that touches it (or log it in Known Issues).

## 1. TypeScript
- `strict` everywhere, plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `verbatimModuleSyntax`.
- **No `any`.** Use `unknown` and narrow. `as` casts only at trust boundaries (parsed JSON after zod, library gaps); comment why.
- **No non-null assertions (`!`)** outside tests. Handle the null.
- Exported functions have explicit return types. Prefer `type` aliases plus discriminated unions over class hierarchies; use classes only for long-lived stateful systems where they read better.
- No TS `enum`. Use `as const` objects or string-literal unions.
- `readonly` for data that shouldn't change (content defs, configs).
- IDs are branded string types (`type ItemId = string & { __brand: 'ItemId' }`) and namespaced: `item:iron-nail`, `poi:haveli`, `scare:door-slam-01`, `flag:n1.fuse-installed`.
- Units in names when ambiguous: `durationMs`, `radiusM`, `speedMps`, `angleRad`.

## 2. Files and naming
| Thing | Convention | Example |
|---|---|---|
| React component | `PascalCase.tsx`, one component per file | `InventoryPanel.tsx` |
| Hook | `useCamelCase.ts` | `usePlayerStats.ts` |
| System | `kebab-case.system.ts` exporting `createXSystem()` | `flashlight.system.ts` |
| Pure logic module | `kebab-case.ts` | `stamina.ts` |
| Store | `kebab-case.store.ts` | `inventory.store.ts` |
| Content data | `kebab-case.ts` under `src/content/<kind>/` | `content/items/consumables.ts` |
| Zod schema | `content/schemas/<kind>.schema.ts` | `item.schema.ts` |
| Unit test | colocated `*.test.ts(x)` | `stamina.test.ts` |
| E2E spec | `tests/e2e/<feature>.spec.ts` | `save-load.spec.ts` |
| Worker | `src/workers/<name>.worker.ts` | `chunkgen.worker.ts` |
| CSS module | `PascalCase.module.css` next to the component | `InventoryPanel.module.css` |

- **Named exports only** (except `React.lazy` targets, which need a default export).
- `index.ts` barrels **only** for a module's public API (`engine/audio/index.ts`). No deep barrel chains.
- Keep files ≤ ~400 lines. Split by responsibility when they grow.

## 3. Module design
- **Pure core, thin shell.** Put logic in pure functions (`stamina.ts`) that are unit-tested; the system (`stamina.system.ts`) wires inputs and outputs and stays thin.
- Dependencies are passed in (`createXSystem({ events, physics, tuning })`). No hidden singletons except the deliberate app-level ones (scheduler, event bus, stores), which are created in one place and passed down. The one module-level singleton is `log` (`engine/core/log.ts`), because error capture, overlays and the fatal screen must share its ring buffer.
- Every system and resource with GPU, physics, audio or listener state has `dispose()`. Every subscription returns an unsubscribe that gets called.
- Errors: never swallow them. Either handle with a fallback and `log.warn`, or let them reach the error boundary. Use `log` (namespaced), not `console.*`. Async work should be cancellable (AbortSignal) when tied to streaming or lifecycle.

## 4. React and R3F rules (hard)
- **No `setState` or zustand writes inside `useFrame` or systems' per-frame paths**, except the throttled UI snapshot publisher (≤10 Hz, with change detection).
- Gameplay logic doesn't live in components' `useFrame`. Components render and register or own systems.
- Hot data goes in refs and mutable sim objects. React state is for UI.
- Memoize geometries and materials (`useMemo`) and **dispose** them on unmount. Prefer shared, cached materials from a factory.
- Avoid inline object or array props on frequently re-rendered R3F elements (they cause reconciliation churn).
- Every async asset boundary gets a Suspense fallback. Never suspend the whole canvas for a streamed chunk; streaming bypasses Suspense.
- Lists of streamed things use stable keys (chunk key, EntityId).
- `extend()` is called once at app start with `three/webgpu` exports. JSX elements must be node-material compatible.

## 5. three.js and TSL rules (hard)
- Import from `three/webgpu`, `three/tsl`, and `three/addons/...`. **Never bare `three`** (it resolves to the WebGL build; see ADR-0008). **Never** `ShaderMaterial`, `RawShaderMaterial`, GLSL strings, `onBeforeCompile`, or pmndrs `postprocessing`.
- TSL: build node graphs once and drive them with `uniform()` nodes. Name shared functions `fooNode` / `Fn` in `engine/render/tsl/`. Comment the math (what it simulates and its units).
- **No allocations in hot loops.** Use module-scope scratch objects (`const _v3 = new Vector3()`), reuse arrays, avoid closures per frame, and never `new Vector3()` inside `update()`.
- Instancing for repeats. Update instance matrices only when they change; set `instanceMatrix.needsUpdate` sparingly.
- Every feature is tested with `?renderer=webgl` too. If an effect must degrade on WebGL, branch on `renderer.backend.isWebGPUBackend` in one place (the effect module) and document it.
- Shadows: opt in per object (`castShadow` only where it matters). Large scatter instances usually don't cast shadows beyond the inner ring.
- Warm-up stand-ins must match the real meshes' pipeline key exactly: the attribute layout and formats, **the index (none, 16- or 32-bit)**, `castShadow` and `receiveShadow` (P5.8: un-indexed road stand-ins left three road kinds to compile in play, an 86 ms frame). `InstancedMesh` is keyed per object: warm it in place (`warmInPlace`). To find a late compile, wrap `WebGPUBackend.prototype.createRenderPipeline` in a dev page and log what's created after play starts.
- In a shadow caster's material, nothing that decides coverage (LOD dither masks, screen-size widening) may use `cameraPosition`: in a shadow pass it is the shadow camera's, tens of metres up the light (P6.3: shader-instanced vegetation cast no shadows at all). Measure from the player's eye (`setViewer` in `game/world/instanced-material.ts`).
- Render layers (`engine/render/layers.ts`): the player's camera, the torch and the lamps see every layer; the sun's far cascades don't see `vegetation`. three r186 gives a shadow camera that sees layer 0 alone the main camera's layers, so a camera meant to see only layer 0 also enables `RENDER_LAYERS.none`.
- Never toggle a live light's `castShadow`: replace the light. three r186 keys render objects by light id + `castShadow`, so switching it off and back on reuses render objects built before, holding the shadow node it disposed in between; any mesh hidden meanwhile (pooled patches, far chunks) crashes the frame it shows again (`FlashlightRig`).

## 6. Performance hygiene
- Measure before optimizing (`?debug` timings, `__DS__.perf()`, the perf E2E). Record significant results in `docs/PERF_LOG.md`.
- Budget your system: know its per-frame ms. Throttle (`tickHz`) anything that doesn't need every frame.
- Main-thread work over 1 ms that isn't per-frame-critical goes to a worker or gets time-sliced.
- Use typed arrays for bulk data; transfer, don't copy, across workers.

## 7. Content and data
- All tunable numbers live in `src/content/tuning/*` or the relevant content defs, never as literals in systems (except physical constants and math).
- Content files export typed data validated by zod at module load in dev and test (`schema.parse`), and once at build in prod (a `pnpm check` content validation step).
- Player-facing strings go through the strings table (`content/strings/en.ts`, Hindi strings alongside) by key. No hard-coded UI text in components. Strings tables are plain typed objects (TypeScript checks them completely, so they skip zod); other languages declare `satisfies StringTable` to mirror `en`'s shape. Debug-only overlays and log messages are not player-facing.
- Fictional brands only; follow the cultural care rules (GDD §14).

## 8. Testing
- **Vitest** for pure logic: Arrange, Act, Assert; deterministic seeds; fake timers for time-based logic; test names describe behaviour (`it('drains stamina faster when exhausted')`).
- Test the contract, not the implementation; no snapshot tests of large objects.
- Every bug fix comes with a regression test where feasible.
- **E2E (Playwright)** drives the game through `window.__DS__` (teleport, input injection, setTime, spawn) and waits on explicit state (`__DS__.ready`, `state()`), never arbitrary timeouts. Screenshots go in `test-results/` as artifacts, not as pixel-exact assertions (GPU nondeterminism).
- Runtime verification by Claude: Playwright MCP navigate → screenshot → console messages → `__DS__` evaluate, on both renderers when rendering changed.

### 8.1 Debug and test hooks (P1)
- Expose test and debug entry points with `exposeDebug(name, value)`, add `__DS__.state()` fields with `exposeDebugState(key, getter)`, and add live-tuning controls with `registerDebugFolder(name, controls)` (`engine/debug/`). All three are no-ops or cheap when the hook is off and return a remover: call them in the `useEffect` (or `init`) that owns the thing and return the remover from its cleanup.
- Don't guard call sites with `?debug` checks; `main.tsx` decides whether the hook exists (dev, test builds, `?debug`).
- Register scheduler systems from a `useEffect` that **creates the system inside the effect** and returns `scheduler.register(...)` (StrictMode runs effects twice; a system built outside the effect would be disposed, then re-registered).
- Code reports problems through `log` (namespaced), never `console.*`. Errors that leave the game unusable go to the fatal store (`onFatal`/`report`), never get swallowed.
- Runtime verification without the Playwright MCP: throwaway `@playwright/test` scripts in `node_modules/.cache/ds-verify/` (ignored, never cleared; `test-results/` is wiped by every E2E run) using `chromium.launch({ channel: 'chromium' })`, which has a WebGPU adapter on the Mac.

### 8.2 TSL typing
- `@types/three` types TSL nodes by kind: colour chains are `Node<'vec4'>`. Write `Fn(([color]: [Node<'vec4'>]) => …)` and pass nodes through; wrapping a plain `Node` in `vec4()` doesn't typecheck.

## 9. Comments and docs
- Comments explain **why** (intent, trade-offs, sources of magic constants), not what.
- TSDoc on exported engine APIs. Link the governing doc section for game rules (`// GDD §7.9 Third Call rule`).
- If you change a contract described in ARCHITECTURE.md, update the doc in the same commit.

## 10. Git
See SESSION_PROTOCOL §9. Summary: `type(scope): subject [PN.k]`, one task per commit, explicit staging, no force-push, tags per phase.

## 11. Formatting and lint
Biome is the source of truth (`pnpm format`, `pnpm lint`). Don't hand-format against it. Disable a rule inline only with a reason comment.
