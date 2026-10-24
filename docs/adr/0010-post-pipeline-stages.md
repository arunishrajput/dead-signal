# ADR-0010: Post pipeline in two stages, with tone mapping between them
- **Status:** Accepted
- **Date:** 2026-10-24 · **Phase:** P1 (P1.7)

## Context
ARCHITECTURE §9.2 planned one effect chain ending in the output transform (AgX tone map + sRGB), which is three's default: `RenderPipeline.outputColorTransform = true` applies `renderOutput()` after the last effect. The P1.7 spike (three 0.186.1, WebGPU and WebGL2) built the frame and had to decide where the effects sit relative to that transform:
- Some effects need **linear, scene-referred** colour: GTAO, the volumetric fog composite and bloom work on light, before it's compressed.
- Others need **display-referred sRGB**: film grain and vignette look wrong on HDR values (AgX then reshapes the noise); a grading LUT is authored in display space; three documents that FXAA needs sRGB input, and SMAA likewise.
- With the transform at the very end, every effect runs in linear HDR, so the second group would be wrong or need per-effect workarounds.

## Decision
- The pipeline has two stages. `PostEffect.stage` is `'hdr'` or `'ldr'`; effects are ordered by `order` within their stage.
- `pipeline.outputColorTransform = false`; the graph is: `pass(scene, camera)` → hdr effects → `renderOutput(toneMapping(AgXToneMapping, exposureUniform, color), NoToneMapping, SRGBColorSpace)` → ldr effects → canvas.
- Exposure is our own `uniform()` passed to `toneMapping()`, not `renderer.toneMappingExposure`. The Canvas is `flat` (renderer `NoToneMapping`) so nothing else tone-maps.
- The graph rebuilds only on a tier change or a debug toggle; effect parameters are uniforms.
- The scene pass has no MSAA (`samples: 0`) and the canvas has `antialias: false`; anti-aliasing is an ldr effect chosen per tier (PRD §6.1).

## Consequences
- ✅ Each effect runs in the colour space it was designed for; FXAA/SMAA/TRAA (P8) drop in as ldr effects.
- ✅ One code path on both backends: verified identical output on WebGPU and WebGL2.
- ⚠️ ldr effects work on 8-bit-range values: an effect that needs HDR headroom must be hdr-stage.
- ⚠️ TRAA in three may expect to run on the scene pass (velocity, depth). If P8 finds it must sit before tone mapping, it becomes an hdr effect; the stage split allows that without changing the pipeline.
- How we'd know it was wrong: banding or clipping in ldr effects, or an AA mode that only works pre-tone-map.

## Alternatives considered
- **Single chain, transform at the end (three's default):** simplest, but grain, vignette, LUT and FXAA would run in HDR.
- **Single chain, transform at the start:** loses HDR for bloom, AO and fog.
- **Per-effect manual conversion:** every ldr effect converts in and out of display space; duplicated, error-prone, and it costs ALU per effect.
