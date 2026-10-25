# ADR-0014: Vegetation: procedural trees, shader instancing, runtime impostors, compile before drawing
- **Status:** Accepted
- **Date:** 2026-10-25 · **Phase:** P5 (P5.1–P5.3; grass added in P5.5)
- **Refines:** ARCHITECTURE §9.1 (materials), §10.2 (chunk contents), ASSETS §2 (no tree assets)

## Context
Phase 5 fills Kalaghat with roads, trees, undergrowth and grass (BUILD_PLAN P5). The constraints that shaped how:
- **No usable CC0 trees.** Poly Haven's scanned trees are 0.4–17 M triangles (`pine_tree_01` 17.4 M, `fir_tree_01` 7.9 M) against the 8k/2k budget (ASSETS §5), and their needles are geometry, so simplifying them destroys them. Deodar, chir pine and banj oak aren't in any CC0 library we can script.
- **three r186 keys `InstancedMesh` shader builds per object** (`RenderObject.getDynamicCacheKey` adds `object.uuid`, a known TODO upstream). With 2 models × 3 species × 2 LODs × bark/foliage, every bucket built its own shader, and a stand-in mesh couldn't warm the real one.
- **Anything drawn while loading compiles on the spot.** With the scene drawn every frame behind the loading screen, new pipelines compiled synchronously: one frame took 5.7 s on a cold shader cache.
- **Noise and alpha testing were the GPU costs.** The road material with MaterialX noise cost +3.2 ms (a hashed gradient noise octave is a few hundred ALU ops); alpha-tested foliage cost +4.4 ms in a forest view, because every stacked card ran the full lighting shader (M4 Pro, 1280×800, WebGPU).

## Decision
- **Procedural trees** (`engine/procgen/tree.ts`, recipes in `content/tuning/trees.ts`): trunk, branches on a golden-angle spiral shaped by the crown (cone, round, top) and alpha-tested foliage cards with rounded normals and per-vertex sway weights; two seeds per species, two LODs (1.4–2.5k and 0.4–0.6k triangles). The foliage atlas is drawn on a canvas at load (`game/world/foliage-texture.ts`): a deodar spray, a chir pine tuft, a banj oak cluster, shading in red and coverage in alpha, tinted per species.
- **Instancing in the shader, not `InstancedMesh`.** Each bucket is a plain mesh over an `InstancedBufferGeometry` with `instanceA` (x, y, z, scale) and `instanceB` (yaw, phase, model); the material turns, scales and places each vertex in `positionNode` and turns the normal itself (normal mapping by a cotangent frame round that normal, `engine/render/tsl/normal-frame.ts`). Buckets with the same material and attribute layout share one shader build, and a zero-area mesh of the same layout warms it.
- **Fades in the shader.** Each material knows its LOD band and fades by the camera's distance to each tree's root with complementary 4×4 Bayer dithers, so the CPU only decides bucket membership (with margins): LOD0/LOD1 per frame with per-tree frustum culling; impostors when the camera has moved 8 m.
- **Impostors baked at load**: 8 orthographic views of each model's LOD0 into a half-float colour atlas and a normal atlas (a row per model); at runtime a camera-facing quad shows the view nearest the camera's bearing in the tree's frame. Far impostors thin out by rank (60% gone by 300 m), hidden by fog.
- **A depth prepass for foliage**: alpha-tested, depth only, drawn first; the lit foliage pass tests against it without writing depth, so it shades only the front card. (For impostors a prepass cost more than it saved.)
- **Texture noise** (`engine/render/tsl/noise-texture.ts`): a baked tileable 4-channel gradient-noise texture and a white-noise cell hash replace MaterialX noise in materials that cover much of the screen.
- **Compile before drawing.** `PostRenderer` holds drawing until `Warmup` has compiled the scene with `compileAsync`; world layers put pre-compile meshes (`engine/render/precompile.ts`) in the scene so materials nothing sees yet compile then too.
- **Pooled trunk colliders**: capsules round trees within 40 m (4 Hz), parked rather than removed (ADR-0013's Rapier issue).
- **Grass (P5.5) is baked, not instanced.** Blades live in a camera-following ring of quadtree patches (8/16/32 m) over a toroidal height-and-weight field; each patch draws a prefix of a rank-sorted (Bayer-ordered) blade pattern baked into plain geometry, one vertex run per blade, with a draw range. Instancing the 7-vertex blade cost 2.0 ms and the same with a 3-vertex blade: the GPU ran instances a few vertices per SIMD group, so cost followed the instance count. Baked, the same view costs 1.2 ms, and 0.45 ms with Lambert lighting (Standard's specular and environment cost the rest).

## Consequences
- ✅ A forest of ~8,000 trees in view range at High: +4.1 ms GPU in a dense highway view on the M4 Pro at 1280×800 (bark +1.2, foliage +1.3, impostors +1.6; it was +6.5 ms before the prepass, the thinning and the per-object builds), 115 draw calls in that view (63 more than without trees), every frame on vsync.
- ✅ Loading to "Click to begin" with the world ready: ~1 s warm, 2.4 s when the vegetation shaders change (WebGPU); no main-thread stall over ~220 ms. A first-ever WebGL load compiles for ~6 s more.
- ⚠️ Shader instancing means our own transform code: anything else that wants instancing (undergrowth, props) follows the same pattern (`instanceA`/`instanceB`, `positionNode`, turned normals).
- ⚠️ Bark still discards (its LOD dither), which costs Apple's hidden-surface removal; an exclusive LOD switch for bark would save ~0.4 ms. Tree shadows: only LOD0 casts (bark, and foliage through its prepass); P6's cascaded shadows revisit it.
- ⚠️ GPU cost on Target-class hardware (M1 at 1080p) is untested; P5.8 and P18 measure it.
- ✅ Grass: 0.28/0.31/0.45/0.76 ms GPU at Low/Medium/High/Ultra in a meadow view (M4 Pro, 1280×800, WebGPU), WebGL 0.4 ms at High with a smaller, sparser ring.
- ⚠️ Baked grass holds its own vertices (~4 MB for both blade shapes at all levels); a different blade shape per tier would need another bake.
- How we'd know it was wrong: LOD pops at walking speed, impostors that read as cards, shader hitches when a species first comes into view, or the forest blowing the frame budget on Target.

## Alternatives considered
- **Blender-generated trees through the asset pipeline:** the same generator work in Python, plus glTF round trips for the sway attributes and no runtime variation; impostors would still need a renderer.
- **`InstancedMesh` or `BatchedMesh`:** both are keyed per object for shader builds (BatchedMesh by its matrices texture), and BatchedMesh has no per-instance attributes for the root and phase.
- **CPU-side dither fades per instance:** fades go stale between impostor rebuilds; the shader knows the camera every frame.
- **Drawing during loading with self-removing pre-compile meshes:** compiled synchronously, a 5.7 s frame.
- **Grass by compute** (cull and append visible blades, then an indirect draw): the cheapest vertex work, but WebGPU only; the WebGL fallback would need this baked path anyway.
