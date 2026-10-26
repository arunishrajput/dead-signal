# ADR-0015: Time of day and lighting: a two-part sky, the sky as the environment, budgeted cascades, a fixed lamp pool
- **Status:** Accepted
- **Date:** 2026-10-26 · **Phase:** P6
- **Refines:** ARCHITECTURE §6 (game clock), §9.3 (lighting and shadows), §9.4 (sky), PRD §6.1 (shadow setup, local lamps)

## Context
Phase 6 lights Kalaghat by a clock: a sun and a moon with phases, cascaded shadows, an environment, readable nights and local lamps (BUILD_PLAN P6). What shaped the design:
- **The sky is most of the screen at night, and night is the game.** Our first sky evaluated Preetham, clouds, two star layers and the moon per pixel: +2.3 ms GPU at 1080p with the sky over most of the screen (M4 Pro), about the terrain splat's cost, for a backdrop.
- **PMREM refreshes cost a frame.** three's `PMREMGenerator` makes a prefiltered environment in ~13–20 draws; the perf route fails on any frame over the draw budget, and WebGL Low had 2 draws to spare.
- **Every cascade redraws every caster in it**, and shader-instanced vegetation (ADR-0014) is one mesh per bucket with `frustumCulled` off, so it is in all of them: a second cascade put Medium at 202 of 200 draws.
- **A lit material samples every shadow map**, and WebGPU's default `maxSampledTexturesPerShaderStage` (and WebGL2's usual texture units) is 16; the near terrain already samples 10.
- **Adding or removing a light recompiles every lit material**, and three r186 binds a shadow map's texture in materials before the map is first rendered.

## Decision
- **A game clock in the engine** (`engine/core/clock.ts`): game minutes at a time scale, holds that stop at a time of day (the nightly 23:55 `broadcast` hold), locks; the game adds nights from dusk, events and a `SaveSlice` (`clock`).
- **A two-part sky** (`engine/render/tsl/sky.ts`) instead of three's `SkyMesh`: a 512×256 sky view (Preetham ported from `SkyMesh` with its per-vertex terms on the CPU, the night gradient, the sunset glow, one cloud layer) redrawn each frame into a half-float render target, and a sky mesh that samples it and adds what must stay sharp (stars that turn with the sky, the moon lit by the sun's direction so phases fall out, the sun disc). +0.9 ms at night, +0.3 ms by day in the same view.
- **The sky view is the environment** (`SkyEnvironmentNode` as `scene.environmentNode`): it answers three's environment context (a direction and a roughness) from the view's mipmaps, as a PMREM would. No prefilter pass: nothing to refresh, nothing pops, no draw-call spike.
- **One key light with `CSMShadowNode`** following the brighter body (they hand over in twilight, when both are dark), cascades and splits per tier, texel-snapped; **vegetation on its own render layer** that only the near cascades see (their splits cover LOD0); **at most 6 shadow maps per material** on any tier (`MAX_SHADOW_MAPS`); Low draws one tree model per species.
- **Exposure fixed per time band** from the time-of-day table, written into the post pipeline each frame; the table (keyed by sun elevation) sets every colour and intensity.
- **A fixed pool of lamp lights** per tier (`engine/render/light-manager.ts`): lamps compete for slots by priority × range / distance, fade in and out, keep their own flicker level for their bulbs; shadowed slots render their map once at creation, then only while they hold a lamp; lamp shadows skip vegetation except on Ultra.

## Consequences
- ✅ Every frame on vsync on the perf route at every tier on both renderers; WebGL draw peaks Low 106/120, Medium 187/200, High 230/300, Ultra 261/450 (P6.3; P6.8's numbers in the session log).
- ✅ Nights read as designed: a gibbous Night 3 by moon and skyglow, a new-moon Night 4 black but for the skyline and the torch.
- ⚠️ The environment is coarse: box-filtered mips, not a GGX convolution, and the sky view has no ground (its lower half fades to a dark tone). Fine for a dark world; wet reflections (P7) may want a better probe.
- ⚠️ Far vegetation casts no sun shadows (past the near cascades), and lamp shadows miss trees below Ultra.
- ⚠️ Ultra has 2 local shadows, not the PRD's first 5: more needs fewer terrain samplers (texture arrays, P18) or a higher device limit (WebGPU only).
- ⚠️ A tier switch builds a new key light and lamp pool, so every lit material recompiles (seconds on WebGL).

## Alternatives considered
- **three's `SkyMesh` plus a separate night sky:** two sky draws, and its own per-pixel clouds; and the cost problem stays.
- **PMREM refreshed every few game minutes, two maps cross-faded:** pop-free, but each refresh adds ~13–20 draws to one frame (over WebGL Low's budget) and the cross-fade doubles environment sampling.
- **Per-cascade culling of instanced vegetation** (instances bucketed per cascade): the right fix for far shadows, but a CPU cull per cascade per frame; the layer split costs nothing and covers LOD0, the only LOD that casts.
- **Requesting a higher `maxSampledTexturesPerShaderStage`:** works on WebGPU on most desktop GPUs (the M4 Pro allows 48), not on WebGL, and every feature must work on both.
- **Adding and removing lamp lights as they come in range:** each change recompiles every lit material.
