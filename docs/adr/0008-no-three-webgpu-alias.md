# ADR-0008: No `three` → `three/webgpu` alias; one instance through the shared `three.core.js`
- **Status:** Accepted
- **Date:** 2026-10-24 · **Phase:** P0 (P0.7)

## Context
ARCHITECTURE §2 planned to alias the bare specifier `three` to `three/webgpu` (exact-match regex) so that our code, drei, @react-three/rapier and three-stdlib all share one three.js module instance. P0.7 had to verify this ("[verify in P0]").

What we found with three 0.186.1, Vite 8.3.5 (Rolldown):
- **The alias breaks the build.** three-stdlib (a dependency of both drei and @react-three/rapier) imports WebGL-only symbols from bare `three`: `WebGLRenderer`, `UniformsLib`, `UniformsUtils`, `ShaderLib` and others. `three.webgpu.js` doesn't export them. Rolldown treats this as a hard error (47 × `MISSING_EXPORT`), and dependency optimization fails.
- **The alias is no longer needed for one instance.** Since the build split into `three.core.js`, both `three.module.js` (WebGL build: core + the WebGL renderer) and `three.webgpu.js` (core + WebGPU renderer, nodes) import and re-export the same `three.core.js`. Core classes (`Object3D`, `Mesh`, `BufferGeometry`, `Vector3`, …) are therefore a single instance whichever entry a library imports. The "Multiple instances of Three.js" guard lives in `three.core.js`.

## Decision
- **No alias.** Our code imports `three/webgpu`, `three/tsl` and `three/addons/*` explicitly, never bare `three`. Third-party code keeps importing bare `three`, which resolves to the WebGL build and shares the core with ours.
- `extend(THREE)` is still called with the `three/webgpu` namespace, so R3F's catalogue has the node materials and WebGPU classes.
- The rule "one three.js instance" stays **hard**. It is now enforced by keeping a single `three` version in the lockfile, not by aliasing.

## Consequences
- ✅ drei, rapier and three-stdlib work unchanged; no shim to maintain.
- ✅ Verified in P0.7: one `three@0.186.1` in the store; `window.__THREE__ === "186"`; no "Multiple instances" warning on either backend; the guard string appears exactly once in the production bundle.
- ⚠️ **Bundle cost:** R3F namespace-imports bare `three` for its catalogue, so the WebGL renderer code from `three.module.js` can't be tree-shaken. Measured: `three/webgpu` alone is 1051 KB min / 285 KB gzip; both builds together are 1406 KB / 370 KB. That's **≈ +85 KB gzip**, about 7% of the PRD §6 initial-JS budget (1.2 MB gzip).
- ⚠️ A library that does `instanceof WebGLRenderer` or reads `renderer.capabilities` WebGL fields still won't work with WebGPURenderer. That is the existing drei allowlist concern (ARCHITECTURE §9.6), unchanged.
- **Revisit when:** the initial JS chunk approaches its budget (P1 code-splitting, P18 perf). The option then: alias `three` to a small local shim that re-exports `three/webgpu` plus only the WebGL-only names three-stdlib needs, and measure whether tree-shaking actually drops the WebGL renderer.

## Alternatives considered
- **Keep the alias and stub missing exports:** imports would be `undefined` at runtime, and three-stdlib modules that use `UniformsUtils` at load time would crash. Rejected.
- **Alias to a shim re-exporting both builds:** works, but conflicting names (e.g. both builds export a `PMREMGenerator`) need hand-curated precedence. R3F's namespace import would keep the WebGL renderer anyway, so it saves little today. Deferred (see Revisit).
