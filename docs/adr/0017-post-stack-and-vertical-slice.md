# ADR-0017: The final post stack: SSAO from depth, bloom from the scene pass, post draws counted apart
- **Status:** Accepted (extended through Phase 8)
- **Date:** 2026-10-26 · **Phase:** P8
- **Refines:** ARCHITECTURE §9.2 (post pipeline), §9.5 (quality tiers), §19 (debug and perf counts), PRD §6.1 (post effects per tier, draw-call budgets)

## Context
Phase 8 completes the post stack (BUILD_PLAN P8.1–P8.5). What shaped the design:
- **One scene pass.** WebGL Medium already draws 196 of its 200 calls on the perf route (P7.8). A depth or normal prepass would draw the scene twice.
- **Transparent sprites write every attachment.** Rain streaks, splashes, fireflies, motes and mist are blended into the colour, but three writes MRT attachments other than `output` with no blending, so an MRT normal would hold the last sprite's.
- **GPU timer queries can't time a chain of small passes on Apple GPUs.** WebGPU sums each pass's begin-to-end timestamps, and Metal samples a pass's start before the pass it reads has finished: P8.1 read 50 ms of "GPU" at a steady 100 fps. WebGL times one query at a time, so nested passes are lumped.
- **Exposure is fixed per time band** (P6.5) and changes by an order of magnitude from dusk to midnight.

## Decision
- **AO is three's `SSAONode`, not `GTAONode`** (the PRD's first pick). Both were tried on the greybox and at the dhaba's truck. r186's GTAO gave weak contact shading and speckled grazing ground at our scale (later upstream fixes reject samples in the centre texel). `SSAONode` (a rotated Vogel disk, one depth tap a sample) is cleaner, has a direct `intensity`, and denoises itself with a depth-aware separable blur. High runs it at half resolution with 12 samples; Ultra at full resolution with 16 (the PRD's "higher-quality AO").
- **Normals for the AO are rebuilt from depth inline** (`getNormalFromDepth`), not written to an MRT: no transparent sprite can corrupt them, and the scene pass keeps one attachment.
- **AO multiplies the composited colour** after the scene pass. That darkens direct light too (torch-lit creases), not only the ambient term. Feeding AO into the materials (`builtinAOContext`) needs it before the scene pass, so a prepass. It fades out with view distance (25–45 m) and behind the haze's exp² density, because the fog is baked into the scene colour.
- **Bloom is three's `BloomNode` on the scene pass's own colour**, not on the hdr chain: only what the scene emits or reflects glows (sodium glass, fireflies, a flash on the wet road), the volumetric shafts don't, and the chain isn't evaluated twice. The bright pass is ours: a soft knee (Karis 2013) on luminance **at the displayed exposure**, so a lamp glows alike at dusk and at midnight, read with four taps a texel so a one-pixel firefly doesn't flicker in the half-resolution target. Not an emissive MRT: a flash on a wet road isn't emissive, and blended sprites would overwrite it.
- **Draw calls are counted per source.** The pipeline wraps its scene pass's `updateBefore` and records that pass's draws and triangles (shadow maps render inside it). PRD §6.1's budgets apply to those. The full-screen post passes are reported apart (`postDrawCalls`, the overlay's `+N post`): each is one quad, and bloom alone is 12.
- **The grade is a 3D LUT baked from parameters** (`gradeColor`, pure and tested) and sampled with three's `Lut3DNode` on every tier: one texture read whatever the grade, warm hues spared from the desaturation so the sodium amber and the torch stay the scene's colour, and an authored LUT can replace it.
- **Lens distortion, chromatic aberration and (P8.2) the screen distortions share one pass** on every tier: each resamples the picture, so it is drawn to a target once and read back at the distorted coordinate (three times with the aberration on High+).
- **The fear and radio effects are uniforms on the existing effects** (P8.2), driven by one game system: the vignette closes in, the grade drains the colour, the lens widens its fringe with each heartbeat, and the same lens pass carries the radio static and Other Kalaghat's tint on every tier. No new pass, and nothing rebuilds as fear rises. The fear itself is a placeholder until P14's Dhadkan system sets it.
- **Motion blur is the camera's only**, from the depth reprojected with last frame's view-projection, reading the scene pass inline (no velocity MRT, no extra pass). Ultra, off by default (a player setting; never with Reduce Motion).
- **Anti-aliasing per tier (P8.3):** none on Low, FXAA on Medium, SMAA on High, TRAA on Ultra (PRD §6.1's "+TRAA"). FXAA and SMAA run in display space after the grade and before the lens pass and the grain. TRAA runs last in the hdr stage, so it also steadies the AO and volumetric jitter and blends the trees' dithered LOD fades, which is what calms foliage shimmer. It reprojects by a velocity MRT; blended sprites write a zero velocity blended like their colour, so the opaque velocity under them stays.
- **The warm-up compiles through the scene pass** (P8.3): three caches a material's build without its MRT, so a scene compiled outside the pass reuses shaders that lack the velocity output (WebGPU rejects the pipelines). When the outputs change at runtime the pipeline makes a new scene pass and invalidates every render object's cache key once.
- **Perf pass #1 (P8.7, `docs/PERF_LOG.md`):** Ultra's volumetric light 64 steps at full resolution → 32 at ¾ (TRAA accumulates the jitter; 7.8 → 2.3 ms at 1080p); TRAA on WebGPU only (on WebGL its copies cost 3×, SMAA there), through a per-effect `runsOn(quality, backend)`; lamps take half the torch's volumetric samples; the warm-up compiles with frustum culling lifted (three's compile skips what the camera can't see).
- **Auto quality is a first-run benchmark in the game's own scene, and dynamic resolution only steps** (P8.4): 5 s of frames at the hardware guess's tier keep it or step down (never up: vsync hides headroom); the render scale (0.6–1) moves in 0.1 steps with a cooldown, stepping down on missed frames and probing up with a backoff, because each change reallocates every render target. Both stay off when `?quality` pins the tier and in test builds.
- **Post costs are measured uncapped**, not with timer queries: `pnpm perf:post` opens the game in new-headless Chromium with vsync and the frame-rate limit off, holds one view, and times frames with every effect on and then with each one off.

## Consequences
- ✅ No extra scene pass and no MRT: the draw-call budgets hold on every tier, and nothing recompiles on a tier switch beyond what already did.
- ✅ Measured at 1920×1080 on the M4 Pro (rain at the dhaba junction, 22:30): AO +0.34 ms on High and +1.4–1.5 ms on Ultra, bloom +0.2–0.3 ms on every tier and both backends, grain and vignette within noise.
- ⚠️ AO is subtle outdoors at night: most of what it would darken is already dark. Retune it when interiors arrive (P10), where corners and furniture are close.
- ⚠️ AO darkens torch-lit creases a little, which a real headlamp wouldn't. Keep its `strength` moderate.
- ⚠️ The bloom's bright pass reads the scene before the volumetric shafts, so a lamp's halo in thick fog comes from the volumetric light, not from bloom.

## Alternatives considered
- **GTAO with an MRT normal:** the normals would hold rain streaks; the speckle remained with depth normals.
- **A depth-normal prepass, AO into the materials:** physically right (AO on the ambient term only), but the scene would be drawn twice: past every WebGL budget from Medium up.
- **Bloom from an emissive MRT:** misses specular highlights (lightning on wet roads) and breaks under blended sprites.
- **Bloom on the hdr chain's output:** the bright pass would re-evaluate the AO and the volumetric composite, and the shafts would bloom.
- **TRAA on High too:** it costs about what SMAA does (P8.3, 1080p, WebGPU: SMAA +0.35 ms, TRAA +0.74 on Ultra), and it is the only one that calms foliage shimmer in motion. But it softens the picture, small blended sprites (the rain's splash rings) fade against its history, and High is the Target default (M1-class): kept on SMAA, with a player AA choice in P12's settings.
- **Camera-only velocity for TRAA (from depth, like the motion blur):** no MRT, but anything that moves by itself (later the creatures) would ghost.
- **Per-effect GPU time from timestamp queries:** unreliable on Apple GPUs for chains of small passes (see Context).
