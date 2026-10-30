---
id: P10-T1-kit
task: P10.1
status: done         # pending | in_progress | done | blocked | abandoned
mode: parallel       # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-30
---

# Brief: the modular building kit (pieces, materials, batching, `?level=kit`)

## Goal
Kalaghat's buildings (GDD §6.2, §13) are assembled from a **1 m-grid modular kit**: walls with door, window and shopfront cut-outs, slabs (floors and ceilings), stairs, roofs (slate, corrugated tin, flat RCC with a parapet), balconies, rolling shop shutters, pillars and chhajja sunshades. Pieces are **generated in code** (pure functions returning geometry, simplified colliders and their openings), drawn with TSL materials per **surface slot** (paint, masonry, concrete, wood, metal, tin, slate, glass) carrying grime, moss, peeling paint and wetness, and **batched**: any number of placed pieces merge into one mesh per slot. A showcase level `?level=kit` shows every piece and a few assembled sample buildings. P10.2 (prefab format and builder, done by the orchestrator after this) builds on your exports, so keep the API small, typed and documented.

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §9.1 Materials, §10.3 (the `engine/procgen` geometry API), §10.4 POIs and buildings, §10.6 Test levels, §12 Physics (colliders created straight on the Rapier world)
- `docs/GDD.md` §13 Visual direction (palette and materials: peeling pastel lime-wash in sky blue, mint, pink; wet slate; rusted tin; moss; mildew; soot)
- `docs/ASSETS.md` §5 Budgets (a kit piece ≤ 500 triangles; a full building shell ≤ 20k)
- `src/engine/procgen/geometry.ts` (GeometryData, `uvBox`, `chamferBox`, `extrude`, `transformGeometry`, `mergeGeometry`, `boxUv`), `src/engine/procgen/buffer-geometry.ts`
- `src/engine/render/tsl/weathering.ts`, `wetness.ts` (`wetMaterial`, `wetSurface`), `texture-set.ts`, `triplanar.ts`
- `src/game/world/roadside-meshes.ts` and `src/game/world/prop-materials.ts` (how existing world meshes build TSL materials, use texture sets and wetness)
- `src/content/tuning/wetness.ts` (per-material wetness kinds)
- `src/game/level/MaterialBalls.tsx`, `src/game/level/LevelScene.tsx`, `src/content/levels/materials.ts`, `src/content/levels/levels.ts`, `src/content/schemas/level.schema.ts` (how a showcase level is wired)
- Texture sets already in the manifest (`assets/manifest.json`): `tex/limewash-blue-01` (2 m), `tex/plaster-white-01` (1 m), `tex/brick-01` (1.5 m), `tex/slate-01` (1.5 m), `tex/tin-rusted-01` (1.8 m), `tex/planks-01` (2 m), `tex/rock-01`, `tex/asphalt-01`. **Use only these**; no new assets.

## Files owned (ONLY these may be created or modified)
- `src/game/buildings/**` (new folder: `kit.ts` pieces, `kit-materials.ts`, `kit-batch.ts`, their `*.test.ts`, anything else the kit needs)
- `src/content/buildings/kit.ts` (new: kit dimensions, paint palette, per-slot looks and weathering amounts; data only)
- `src/content/schemas/kit.schema.ts` (new: zod schema for the above)
- `src/content/levels/kit.ts` (new showcase level), `src/content/levels/levels.ts` (register it)
- `src/content/schemas/level.schema.ts` (only: add `'kit'` to the `showcase` enum)
- `src/game/level/KitShowcase.tsx` (new), `src/game/level/LevelScene.tsx` (only: mount `KitShowcase` for `showcase === 'kit'`, like `materials`; and its colliders if you put them there)
- `src/engine/core/flags.ts` and its test, **only if** `?level=kit` isn't accepted without a change
- `tests/e2e/kit.spec.ts` (new, state-only)
- `docs/ARCHITECTURE.md` §10.4 only (append a "Kit (P10.1)" paragraph documenting the as-built API); CLAUDE.md's `?level` list (add `kit`)

Do NOT touch `assets/manifest.json`, `src/generated/**`, `public/**`, `scripts/**`, `docs/ASSETS.md` or `PROGRESS.md` (another worker owns the asset files in parallel).

## Interfaces / contracts to honor
Final names are yours, but keep this shape (P10.2 depends on it) and document the as-built signatures in ARCHITECTURE §10.4:

```ts
// src/game/buildings/kit.ts — pure, no three.js scene objects, no allocation concerns (build-time code)
export type KitSlot = 'paint' | 'masonry' | 'concrete' | 'wood' | 'metal' | 'tin' | 'slate' | 'glass';
export type KitGeometry = GeometryData & {
  /** Per vertex, 0 indoors … 1 outdoors: scales wetness, moss and rain streaks (interiors never get wet). */
  readonly exposure: Float32Array;
};
export type KitCollider = {
  readonly center: readonly [number, number, number];
  readonly half: readonly [number, number, number];
  /** Rotation as a quaternion [x, y, z, w] (pitched roofs, stair ramps); omitted = axis-aligned. */
  readonly rotation?: readonly [number, number, number, number];
};
export type KitOpening = {
  readonly kind: 'door' | 'window' | 'shopfront';
  /** The opening's rectangle in the piece's frame: centre, width, height, and the wall normal (outward). */
  readonly center: readonly [number, number, number];
  readonly width: number;
  readonly height: number;
  readonly outward: readonly [number, number, number];
};
export type KitPiece = {
  readonly parts: Partial<Record<KitSlot, KitGeometry>>;
  readonly colliders: readonly KitCollider[];
  readonly openings: readonly KitOpening[];
};
/** Plain-data piece specs (P10.2's prefab schema embeds these; mirror them as zod in kit.schema.ts). */
export type KitPieceSpec =
  | { kind: 'wall'; width: number; height?: number; openings?: readonly OpeningSpec[]; /* plinth, extendStart/End (corner overlap), outside/inside slots, … */ }
  | { kind: 'slab'; width: number; depth: number; /* top/bottom slots, thickness */ }
  | { kind: 'stairs'; width: number; rise: number; run: number; /* steps */ }
  | { kind: 'roof'; style: 'slate' | 'tin' | 'rcc'; shape?: 'gable' | 'lean-to' | 'flat'; width: number; depth: number; /* pitch, overhang, parapet */ }
  | { kind: 'balcony'; width: number; depth: number; railing?: 'metal' | 'wood' }
  | { kind: 'shutter'; width: number; height: number; open?: number /* 0 closed … 1 rolled up */ }
  | { kind: 'pillar'; height: number; /* size */ }
  | { kind: 'awning'; width: number; depth: number };   // concrete chhajja over an opening
export type OpeningSpec = {
  kind: 'door' | 'window' | 'shopfront';
  x: number;            // the opening's left edge along the wall, m from its start (grid-aligned in practice)
  width: number; height?: number; sill?: number;
  bars?: boolean; shutters?: 'open' | 'closed' | 'none'; glass?: boolean;
};
export function buildKitPiece(spec: KitPieceSpec, dims?: KitDims): KitPiece;
```
- **Frame convention** (document it): Y up, metres. A wall runs from x = 0 to x = width along +x, standing on y = 0, **centred on z = 0** with its exterior face towards −z (so a building's footprint edges are wall centrelines). Slabs, roofs, balconies span x ∈ [0, width], z ∈ [0, depth]. Door openings leave the leaf out (P10.4 hangs dynamic door leaves in them): provide `doorLeafGeometry(width, height)` (a plank door with a frame-side hinge at x = 0) for P10.4.
- **UVs:** textures must tile continuously across neighbouring pieces: compute box-projected UVs from the **placed** (building- or world-space) position at batch time, not per piece.
```ts
// src/game/buildings/kit-batch.ts
export type PlacedPiece = { readonly piece: KitPiece; readonly matrix: Matrix4; readonly paint?: Paint };
export type Paint = { readonly color: string /* #rrggbb sRGB */; readonly peel: number /* 0–1 */ };
/** Merges placed pieces into one BufferGeometry per slot, with `position`, `normal`, `uv` (world box UVs), `exposure` and `paint` (vec4: linear rgb + peel) attributes. */
export function batchKit(placed: readonly PlacedPiece[]): Partial<Record<KitSlot, BufferGeometry>>;
// src/game/buildings/kit-materials.ts
/** One TSL node material per slot, shared by every batched building. Reads `paint` and `exposure`. */
export function createKitMaterials(o: { textures: …; wetness: UniformNode<'float', number> | null; … }): { readonly materials: Record<KitSlot, Material>; dispose(): void };
```
- Materials: `MeshStandardNodeMaterial` (or `standardNodeMaterial` from `wetness.ts`) built from the texture sets with the TSL weathering layers: paint = `plaster-white` tinted by the vertex `paint` colour, peeling (`peelingPaint`) by `paint.w` to bare plaster or brick; grime bands rising from the ground and rain streaks on exterior faces; moss on up-facing exterior faces (slate, concrete ledges, plinths); rust on metal; `wetMaterial` with `wetness × exposure`. Glass is dark and dirty (no transparency needed: a dim reflective pane). No `ShaderMaterial`/GLSL. Must work on `?renderer=webgl`.
- The palette (content): GDD §13's sky blue, mint, pink, white, plus ochre and a faded green; peel amounts per building are chosen by whoever places them.
- Budgets: every piece ≤ 500 triangles at its largest catalogue size (unit test over the catalogue); corrugation of tin comes from the texture/normal, not geometry.
- Colliders: simplified boxes only (wall segments split around openings, slabs, a ramp box per flight, roof planes). Doors: no collider in the opening (the leaf will have one).

## Steps
- [x] s1. `kit.ts` pieces: walls with openings (door, window with frame, sill, optional bars and wooden shutters, shopfront), slabs, stairs, roofs (slate gable/lean-to, tin gable/lean-to, RCC flat with parapet), balcony, rolling shutter, pillar, awning; colliders and openings per piece; `doorLeafGeometry`. Content: `content/buildings/kit.ts` + schema (dims: storey 3 m, wall 0.23 m, slab 0.15 m, door 1.0 × 2.1 m, window 1.0 × 1.2 m on a 0.9 m sill, plinth 0.45 m; palette; looks). Unit tests: every catalogue piece within budget, finite, consistent winding (outward normals), colliders cover the wall minus its openings (a point in a door opening is in no collider), openings reported where cut.
- [x] s2. `kit-batch.ts`: merge by slot with world box UVs, `exposure`, `paint`; Uint32 indices when needed. Unit tests (attribute lengths, UV continuity across two adjacent walls, slot grouping).
- [x] s3. `kit-materials.ts`: the eight slot materials with weathering and wetness as above; dispose.
- [x] s4. `?level=kit` showcase (`content/levels/kit.ts`, `KitShowcase.tsx`): a row of every piece kind and variant on a flat ground, and three assembled samples (a two-storey lime-washed house with a slate roof, a balcony and a chhajja; a shop with a half-open rolling shutter and a tin lean-to; a tin-roofed shack with a door and a barred window), with their colliders (walk into them). Everything batched: the whole showcase is about one draw call per slot (count with `__DS__` / the debug overlay). Lighting: the level's own moonlight and ambient, plus whatever the greybox/material levels use; add a `__DS__.kit` debug hook (`stats()` → draws, triangles per slot, piece count). Dispose geometries and materials on unmount.
- [x] s5. `tests/e2e/kit.spec.ts` (state-only, both renderers, CI-capable: no pixel reads): the level loads with no console errors, `__DS__.kit.stats()` reports all eight slots and draw calls within the bound, the player walking into a wall stops (or a ray cast hits a kit collider).
- [x] s6. Runtime check with Playwright MCP: start `pnpm dev --port 5180` in the background, open **a new tab** (another worker may share the browser), screenshot `http://localhost:5180/?debug&level=kit&renderer=webgpu` and `…&renderer=webgl` close up on the samples (walls, peeling paint, moss, slate, tin, shutters), check the console. Fix what looks wrong. Attach the screenshot paths in your final report.
- [x] s7. Docs: ARCHITECTURE §10.4 "Kit (P10.1)" paragraph (API, frame convention, slots, attributes, measured triangles and draw calls); CLAUDE.md `?level` list gets `kit`. `pnpm check` green.

## Acceptance criteria
- [x] `?level=kit` shows every piece and three assembled samples on both renderers, no console errors; materials read as GDD §13 (pastel lime-wash peeling to plaster/brick, wet slate, rusted tin, moss on ledges, grime at the base).
- [x] Batching: the showcase draws ≤ ~1 call per slot (+ shadows), measured and written in the ARCHITECTURE paragraph.
- [x] Every catalogue piece ≤ 500 triangles (unit test); colliders exclude door openings (unit test).
- [x] `pnpm check` passes (typecheck, Biome, layer check, unit tests); `pnpm test:e2e -- kit` passes on both projects.

## Verification commands
```bash
pnpm check
pnpm test -- buildings
pnpm test:e2e -- kit
```

## Out of scope
- The prefab format, building expander (footprint → walls), time-sliced builder, POI placement, LOD, streaming (P10.2/P10.3, orchestrator).
- Door behaviour (P10.4), interior lighting/culling (P10.5), real POIs (P10.6), props (P10.7, another worker).
- New textures or any asset pipeline change; dependency changes.

## Blockers
_(none)_

## Resume Log
- 2026-10-30T17:30 created by orchestrator
- 2026-10-30T20:25 s1 done: kit pieces (walls with door/window/shopfront cuts on a T-junction-free grid, slabs, stairs, slate/tin gable+lean-to and RCC roofs, balcony, rolling shutter, pillar, awning), colliders, openings, doorLeafGeometry, onWallFace; content kit + schema; catalogue max 404 tris (balcony-metal), walls max 398; verified: `./node_modules/.bin/vitest run src/game/buildings` → 91 passed; tsc app clean; biome clean; layer check passed. Note: `pnpm <script>` refuses to run in this worktree (pnpm deps check vs the symlinked node_modules), so run `./node_modules/.bin/<tool>` directly.
- 2026-10-30T20:26 s2 done: batchKit merges placed pieces per slot (position, normal, world kitUv uv in metres, exposure, paint vec4 linear rgb + peel with `inside` colour on exposure-0 faces, ground = y above `groundY`), Uint16/Uint32 by size; verified: `./node_modules/.bin/vitest run src/game/buildings` → 97 passed (continuity across two walls at 4 headings, slot grouping, 32-bit switch, paint/ground, turned UVs); tsc + biome + layers clean.
- 2026-10-30T20:28 s3 done: createKitMaterials (8 MeshStandardNodeMaterials: lime-wash = vertex paint x plaster albedo, mottled, peelingPaint to plaster/brick patches; kit grime (noise-texture patches, ground band from `ground`, streaks x exposure); moss x exposure; rust on metal; dirty dark glass; wetMaterial with wetness x exposure), kitTextureIds, dispose; flat fallback when a set is missing; verified: vitest buildings → 99 passed; tsc clean. Shader compile is checked in the browser in s4/s6.
- 2026-10-30T20:44 s4 done: `?level=kit` (content/levels/kit.ts, showcase enum, LEVELS), kit-showcase.ts (house/shop/shack + 3 catalogue rows, 53 pieces), kit-colliders.ts (placeColliders, composes piece + placement rotation), KitShowcase.tsx (textures -> materials, batchKit, colliders on Rapier with surfaces, `__DS__.kit.{stats,visible}` + state), mounted in LevelScene inside Physics; peel/moss/grime moved to texture noise (kit-weathering.ts) after measuring MaterialX cost; verified in browser (WebGPU + WebGL, no console errors): 8 draws (main pass; +16 for shadow/depth passes), 5,933 tris, 176 colliders; walk into house side wall stops at x=-6.565 (face -6.885 + capsule); castDown slate roof 7.11 stone, shack roof tin; WebGL gpuMs hidden 7.2 / flat 6.9 / kit 7.6 ms at 2877x1940 with the house filling half the view; full unit suite 906 passed, tsc (app/node/e2e) + biome + layers clean. Dev server here needs a throwaway config allowing the main checkout's node_modules (fs.allow), kept in the session scratchpad, not the repo.
- 2026-10-30T20:52 s5 done: tests/e2e/kit.spec.ts (state only): all 8 slots drawn with 8 draws, >40 pieces, >100 colliders, castDown lands on the slate ridge (>6.5 m) and the shack's tin roof (surface tin), no console errors; walking 2 sim-seconds into the house's +x wall stops a capsule radius off its face. Verified: `playwright test -c <scratch config: own port 4187 + own dist-test build> kit` → 4 passed (webgl + webgpu, 12.4 s); `CI=1 … --project=webgl` (SwiftShader, Low) → 2 passed (~25 s each). `pnpm test:e2e` itself can't run in this worktree (pnpm deps check) and would reuse another worker's server on 4173.
- 2026-10-30T20:58 s6 done: Playwright MCP on :5180 (own tab, closed after), both renderers, 0 console errors. Fixed what looked wrong: sample peel too heavy (house 0.55 -> 0.35, shop 0.7 -> 0.5, brickShare 0.4 -> 0.3; in s4's commit) and MaterialX weathering cost on screen-filling walls (moved to texture noise, kit-weathering.ts). Screenshots (main checkout's gitignored .playwright-mcp/): kit-webgpu-house-final.png, kit-webgpu-shop.png, kit-webgpu-shop-wet.png, kit-webgpu-shack.png, kit-webgpu-roofs.png, kit-webgl-house-final.png, kit-webgl-shack.png, kit-webgl-pieces.png.
- 2026-10-30T21:02 s7 done: ARCHITECTURE §10.4 "Kit (P10.1)" paragraphs (API, frame convention, slots, attributes, colliders, budget, materials and measured cost, showcase: 53 pieces, 5,933 tris, 176 colliders, 8 draws); CLAUDE.md `?level` list gets `kit`. Verified (pnpm check's steps run directly): tsc app/node/e2e OK; biome check . clean (557 files); layer check passed (450 files); vitest 113 files / 906 tests passed. Brief done.
