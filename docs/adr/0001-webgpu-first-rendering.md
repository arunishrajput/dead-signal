# ADR-0001: WebGPU-first rendering with TSL and automatic WebGL2 fallback
- **Status:** Accepted (owner decision, planning session). **Validated by the P1.7 spike (2026-10-24):** three 0.186.1's TSL `RenderPipeline` with `pass()`, AgX via `toneMapping()`, `renderOutput()` and custom TSL grain and vignette renders identically on WebGPU and WebGL2 (R3F 9.8.2), with no errors. The fallback plan below was not needed.
- **Date:** 2026-10-24 · **Phase:** planning

## Context
The game needs high-end visuals (volumetric fog, GPU rain, dense instanced forests, a rich post stack) at 60 FPS in the browser, on as many desktops as possible. three.js now ships `WebGPURenderer`, which runs on a WebGPU backend and falls back to a WebGL2 backend automatically. Materials and post effects written in **TSL** (Three Shading Language) compile to WGSL or GLSL for either backend. The mature WebGL ecosystem (GLSL `ShaderMaterial`, pmndrs `postprocessing`, many drei shader helpers) does **not** run on `WebGPURenderer`.

## Decision
- Render with `WebGPURenderer` from `three/webgpu`, created through R3F 9's async `gl` factory. Default to WebGPU when an adapter exists, else force the WebGL backend (`forceWebGL`). `?renderer=` overrides.
- **All custom shading in TSL node materials.** Post-processing uses three's TSL post pipeline. No GLSL, `ShaderMaterial`, `onBeforeCompile` or pmndrs postprocessing.
- drei is used only from an allowlist of renderer-agnostic helpers (ARCHITECTURE §9.6).
- Every feature must work on the WebGL backend. Compute-heavy effects (GPU rain, volumetrics) get simplified fallback paths isolated inside their effect modules.

## Consequences
- ✅ One shader codebase for both backends. Compute shaders are available on WebGPU. Future-proof.
- ✅ Graceful reach to any WebGL2 browser.
- ⚠️ TSL APIs evolve quickly and have less documentation and training data, so versions are pinned and installed type definitions are the reference when verifying.
- ⚠️ Some ecosystem helpers are unusable; we build our own (sky, reflections, outlines).
- ⚠️ R3F + WebGPURenderer has edge cases (e.g. `extend`, render loop ownership) that are validated in Phase 0/1.
- **Fallback plan:** if the P1.7 spike shows a blocking gap (e.g. TSL post unusable on the WebGL backend), stop and present options to the owner: (a) work around it by writing the effect differently, (b) pin a different three version, (c) **WebGL-first** (`WebGLRenderer` + GLSL + pmndrs postprocessing), recorded as a superseding ADR.

## Alternatives considered
- **WebGL2-first (WebGLRenderer + GLSL + pmndrs postprocessing):** the most mature and best-known stack, but moving to WebGPU later would mean rewriting every shader. The owner chose WebGPU-first.
- **Babylon.js / PlayCanvas:** strong WebGPU engines, but they lose the React/R3F composition model the owner asked for and the R3F ecosystem.
