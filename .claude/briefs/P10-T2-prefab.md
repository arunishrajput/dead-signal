---
id: P10-T2-prefab
task: P10.2
status: done         # pending | in_progress | done | blocked | abandoned
mode: sequential     # sequential (main working tree) | parallel (isolation: worktree)
branch: "-"
created: 2026-10-30
---

# Brief: the POI prefab format and its time-sliced builder

## Goal
POIs (the dhaba, the bazaar, the mandir in P10.6; the rest later) are **data**: a zod `PoiPrefab` in `src/content/pois/` describes buildings by **footprint and storeys** (the builder expands them into P10.1 kit pieces, as `kit-showcase.ts` does by hand), free kit pieces, props, lights, doors, rooms, markers, hide spots, interactables, audio zones, triggers and extra colliders, in POI-local coordinates. A **pure, time-sliced builder** turns a prefab plus a world origin into a `PoiBuild`: batched shell and interior geometry per kit slot, world-space colliders, rooms, doors, props, lights, markers and the rest, without ever spending more than a frame budget (2 ms) in one slice. P10.3 (placement, LOD, streaming), P10.4 (doors) and P10.5 (interiors) consume `PoiBuild`; nothing here touches React, Rapier or the scene.

## Read first
- `CLAUDE.md`
- `docs/ARCHITECTURE.md` §10.4 (all of it: the kit API as built), §10.5 (EntityIds), §12 (colliders)
- `docs/GDD.md` §6.2 (the POIs this format must be able to express)
- `src/game/buildings/kit.ts`, `kit-types.ts`, `kit-batch.ts`, `kit-colliders.ts`, `kit-showcase.ts` (its `storeyWalls`/`edgeMatrix` is the hand-written version of the expander you generalise), `src/content/schemas/kit.schema.ts`, `src/content/buildings/kit.ts`
- `src/content/schemas/world.schema.ts` (POI ids `poi:<name>`), `src/content/world/layout.ts` (POI positions, yaw and pads)
- `src/game/level/KitShowcase.tsx` (where the test prefab gets shown)

## Files owned (ONLY these may be created or modified)
- `src/content/schemas/prefab.schema.ts` (new) and its test
- `src/content/pois/index.ts` (new: `POI_PREFABS: Readonly<Record<PoiId, PoiPrefab>>`, empty but for the test prefab), `src/content/pois/test-prefab.ts` (new)
- `src/game/buildings/prefab-expand.ts`, `prefab-builder.ts`, `kit-batcher.ts` (new) and their tests; `src/game/buildings/kit-batch.ts` (only to reimplement `batchKit` on the incremental batcher, behaviour unchanged, its tests still passing)
- `src/game/buildings/kit-showcase.ts`, `src/game/level/KitShowcase.tsx`, `src/content/levels/kit.ts` (only to add the test prefab to `?level=kit`, built through the time-sliced builder, plus a `__DS__.prefab` debug hook)
- `tests/e2e/kit.spec.ts` (extend: the test prefab builds, slice times within budget)
- `docs/ARCHITECTURE.md` §10.4 (append a "Prefabs (P10.2)" paragraph)

## Interfaces / contracts to honor
POI-local frame: origin at the POI's `position` on its pad, y up, rotated by the POI's `yawDeg`; all prefab coordinates are in it. Everything the builder emits is in **world** space.

```ts
// content/schemas/prefab.schema.ts (zod; types inferred). Indicative: refine names, keep the shape.
const Edge = z.enum(['front', 'back', 'left', 'right']);           // front = +z side of the footprint, as kit-showcase
const DoorSpec = z.object({ id: z.string().regex(/^[a-z0-9-]+$/).optional(), state: z.enum(['closed', 'open', 'locked', 'none']).default('closed'), hinge: z.enum(['left', 'right']).default('left') });
// A wall opening in a prefab: the kit's OpeningSpecSchema plus what the building adds on top of it.
const PrefabOpening = OpeningSpecSchema.extend({ door: DoorSpec.optional() /* kind 'door' only */, rolling: z.number().min(0).max(1).optional() /* shopfront: a rolling shutter, 0 shut … 1 up */, awning: z.boolean().optional() /* a chhajja over it */ });
const Storey = z.object({
  height: z.number().positive().optional(),            // default KIT.dims.storeyM
  openings: z.partialRecord(Edge, z.array(PrefabOpening)).default({}),
  enterable: z.boolean().default(false),               // a room: interior culling, ambient, shelter, reverb (P10.5)
  floor: z.enum(['concrete', 'wood', 'masonry']).default('concrete'),
  partitions: z.array(z.object({ from: Vec2, to: Vec2 /* axis-aligned, building-local, on the grid */, openings: z.array(PrefabOpening).default([]) })).default([]),
  reverb: z.string().optional(),                        // a reverb space id (content/audio/reverb.ts); default 'room'
  plinth: z.boolean().optional(), outside: KitSlot.optional(), inside: KitSlot.optional(),
});
const Building = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  position: Vec3, yawDeg: z.number().default(0),       // the footprint's (0, 0) corner in POI space
  footprint: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  storeys: z.array(Storey).min(1),
  roof: z.object({ style: z.enum(['slate', 'tin', 'rcc']), shape: z.enum(['gable', 'lean-to', 'flat']).optional(), pitchDeg: z.number().optional(), overhangM: z.number().optional() }),
  paint: z.object({ color: Hex, peel: z.number().min(0).max(1), inside: Hex.optional() }),
  balconies: z.array(z.object({ storey: z.number().int().min(1), edge: Edge, x: z.number(), width: z.number(), depth: z.number(), railing: z.enum(['metal', 'wood']).default('metal') })).default([]),
  stairs: …external flights against a wall (storey n → n+1, or to the roof), kit `stairs` pieces…,
});
export const PoiPrefabSchema = z.object({
  id: z.string().regex(/^prefab:[a-z0-9-]+$/),
  poi: z.string().regex(/^poi:[a-z0-9-]+$/),
  buildings: z.array(Building).default([]),
  pieces: z.array(z.object({ spec: KitPieceSpecSchema, position: Vec3, yawDeg: z.number().default(0), paint: …optional, interior: z.boolean().default(false) })).default([]),
  props: z.array(z.object({ asset: z.string().regex(/^mdl\//), position: Vec3, yawDeg: z.number().default(0), scale: z.number().positive().default(1), collider: z.enum(['box', 'none']).default('box'), interior: z.boolean().default(false) })).default([]),
  lights: z.array(z.object({ id, position, kind: z.enum(['bulb', 'tube', 'lantern', 'oil-lamp']), color?, intensity?, rangeM?, flicker?, on: z.boolean().default(true), interior: z.boolean().default(true) })).default([]),
  markers: z.record(z.string(), z.object({ position: Vec3, yawDeg: z.number().default(0) })).default({}),
  hideSpots / interactables / triggers / audioZones (boxes or points with ids) / colliders (extra boxes): all default [].
});
```
- Validate cross-field rules with `superRefine`: ids unique; openings inside their wall and not overlapping (reuse the kit's checks by building the wall spec); `door` only on `kind: 'door'`; an **enterable** storey's building must end up at a world yaw that's a multiple of 90° (rooms are axis-aligned boxes for ambient volumes and shelters) — check that in the builder (it knows the POI yaw), with a clear error.
- **Stable EntityIds** (§10.5): doors `${poi}/door:${building}-${storey}-${edge}-${n}` unless `door.id` is given (`${poi}/door:${id}`); rooms `${poi}/room:${building}-${storey}`; lights, props with ids, hide spots, interactables likewise `${poi}/<kind>:<id>`.

```ts
// game/buildings/kit-batcher.ts: batching in slices
export type KitBatcher = { add(p: PlacedPiece): void; readonly vertices: number; finish(): Partial<Record<KitSlot, BufferGeometry>> };
export function createKitBatcher(): KitBatcher;   // add() transforms one piece into per-slot chunks; finish() concatenates (memcpy) and builds geometries
// game/buildings/prefab-expand.ts: pure, cheap
export type PieceJob = { readonly spec: KitPieceSpec; readonly matrix: Matrix4; readonly paint?: Paint; readonly groundY: number; readonly layer: 'shell' | 'interior' };
export function expandPrefab(prefab: PoiPrefab, origin: PoiOrigin, kit?: KitDef): { jobs: PieceJob[]; rooms: …; doors: …; /* everything else already in world space */ };
export type PoiOrigin = { readonly x: number; readonly y: number; readonly z: number; readonly yawDeg: number };
// game/buildings/prefab-builder.ts
export type PoiBuild = {
  readonly poi: string;
  readonly shell: Partial<Record<KitSlot, BufferGeometry>>;     // building walls, slabs, roofs, balconies, awnings, shutters, exterior free pieces
  readonly interior: Partial<Record<KitSlot, BufferGeometry>>;  // partitions and interior free pieces (P10.3 shows them only near)
  readonly colliders: readonly PlacedCollider[];                // world frame, shell + interior pieces + props' boxes + extra colliders
  readonly rooms: readonly { id: string; building: string; min: V3; max: V3; reverb: string; portals: readonly KitOpening[] /* world: the room's doors and windows */ }[];
  readonly doors: readonly { id: string; hinge: V3; yawRad: number; width: number; height: number; state: 'closed' | 'open' | 'locked'; outward: V3; rooms: readonly string[] }[];
  readonly props: readonly { asset: string; matrix: Matrix4; interior: boolean; collider: 'box' | 'none' }[];
  readonly lights / markers / hideSpots / interactables / triggers / audioZones: world-space copies with EntityIds;
  readonly bounds: { min: V3; max: V3 };                        // shell AABB
  readonly stats: { pieces: number; triangles: number; slices: number; maxSliceMs: number; totalMs: number };
};
/** A generator: each `next()` does a bounded amount of work; `runSliced` drives it within `budgetMs` per call. */
export function buildPoi(prefab: PoiPrefab, origin: PoiOrigin, kit?: KitDef): Generator<void, PoiBuild, void>;
export function runSliced<T>(job: Generator<void, T, void>, budgetMs: number, now?: () => number): { done: true; value: T } | { done: false };
```
- A door opening gets no leaf here (P10.4 hangs leaves from `doors`); `state: 'none'` emits no door at all (an open doorway).
- A rolling shutter on a shopfront becomes a kit `shutter` piece in the opening (kit-showcase shows the matrix); `awning: true` adds a kit `awning` over the opening (`onWallFace`).
- Room boxes: the storey's inner footprint (wall thickness in), floor to ceiling; portals: every door and window opening of that storey (from the walls' `openings`, transformed).
- Slice granularity: one piece (build + batch-add) per step at most; `finish()` concatenation may be one step (it's memcpy). If one piece can exceed the budget, report it.

## Steps
- [x] s1. `kit-batcher.ts` (incremental) and `batchKit` on top of it (existing kit-batch tests unchanged and green; one new test: batching in several `add`s equals `batchKit` of all).
- [x] s2. `prefab.schema.ts` with refinements + unit tests (valid prefab parses with defaults; each refinement rejects a bad prefab with a readable message).
- [x] s3. `prefab-expand.ts`: buildings → wall/slab/roof/balcony/awning/shutter/stair jobs (corners as kit-showcase: back and front run past the corners, sides fit between; the storey's floor slab; the roof on the top storey), partitions as interior walls, free pieces; rooms, doors and portals in world space with EntityIds. Unit tests on a small prefab: job counts, a door's world hinge and yaw under a 90° POI yaw, room boxes, a 45° enterable building throws.
- [x] s4. `prefab-builder.ts`: `buildPoi` generator + `runSliced`; colliders via `placeColliders` plus props' boxes (from the prop's asset size if known? No: a prop collider is a box the prefab gives or, by default, a placeholder 0.5 m cube centred 0.25 m up: P10.3 replaces it with the model's bounds once loaded: document it) and extra boxes; stats. Unit test: building `content/pois/test-prefab.ts` with a 2 ms budget never has a slice over budget by more than one piece's cost (use an injected fake clock to make it deterministic, plus one real-clock smoke test that only checks it completes).
- [x] s5. `content/pois/test-prefab.ts` (`prefab:test`, poi `poi:test`): a two-storey enterable house with a partition, a shop with a rolling shutter and an awning, a lean-to shed, a few free pieces (pillars, a slab porch), 6–8 props from P10.7 (`mdl/charpai-01`, `mdl/bench-wood-01`, `mdl/table-wood-01`, `mdl/tin-trunk-01`, `mdl/lantern-hurricane-01`, `mdl/gas-cylinder-01`), two lights, two markers, a hide spot. Show it in `?level=kit` at a new marker, built through `buildPoi` + `runSliced(…, 2)` from a scheduler system (not in render), shell + interior meshes with the kit materials, colliders created once, props drawn as plain models (no instancing yet; P10.3 decides), `__DS__.prefab.stats()` → the build's `stats` plus `rooms`, `doors`. Extend `tests/e2e/kit.spec.ts`: the prefab completes, `maxSliceMs` ≤ 2 ms plus one piece (assert ≤ 4 on CI's slow runner, ≤ 2.5 locally: read `process.env.CI`), rooms ≥ 2, doors ≥ 2, no console errors.
- [x] s6. Runtime check with Playwright MCP (`pnpm dev --port 5180`, new tab): screenshots of the test prefab on both renderers; console clean. Docs: ARCHITECTURE §10.4 "Prefabs (P10.2)" paragraph (schema, frame, expansion rules, EntityIds, `PoiBuild`, slicing, measured build time and slice max). `pnpm check` green.

## Acceptance criteria
- [x] Schema tests: defaults, every refinement.
- [x] The test prefab builds within ≤ 2 ms per frame (time-sliced; measured max slice reported), in unit tests (fake clock) and in the browser (`__DS__.prefab.stats()`).
- [x] `?level=kit` shows the test prefab on both renderers, no console errors; `pnpm check` and `pnpm test:e2e -- kit` pass.

## Verification commands
```bash
pnpm check
pnpm test -- buildings prefab
pnpm test:e2e -- tests/e2e/kit.spec.ts
```

## Out of scope
- World placement, LOD, streaming, collider pooling (P10.3); door leaves and behaviour (P10.4); ambient volumes, shelters, reverb registration, light-manager registration, culling (P10.5); real POI content (P10.6).
- Changes to the kit pieces themselves (report a needed kit change under Blockers unless it's a one-line bug fix in `kit-*.ts`, which you may make with a test).
- Dependency changes; `PROGRESS.md`.

## Blockers
_(none)_

## Resume Log
- 2026-10-30T21:10 created by orchestrator
- 2026-10-30T21:08 s1 done: kit-batcher.ts (createKitBatcher: add → per-slot chunks, finish → concat + index offset; Paint/PlacedPiece/KIT_ATTRIBUTES moved there, re-exported by kit-batch.ts), batchKit = batcher in one go; verified: vitest src/game/buildings → 5 files, 108 passed; pnpm typecheck → clean
- 2026-10-30T21:11 s2 done: prefab.schema.ts (PoiPrefabSchema + superRefine: unique ids per kind and door EntityIds, openings fit/no overlap/door-only-on-door/rolling-only-on-shopfront/awning under wall top, roof style vs shape, partitions on grid/axis-aligned/inside, balconies and stairs fit; PREFAB_DEFAULTS; shared helpers entityId/doorLocalId/roomLocalId/ceilingHeight/openingSpan/stairsRise); test at src/game/buildings/prefab-schema.test.ts (content may import zod only, so schema tests live in game as layout.test.ts does); verified: vitest prefab-schema → 27 passed; pnpm typecheck clean; check:layers passed
- 2026-10-30T21:16 s3 done: prefab-expand.ts (expandPrefab → world-space PieceJobs (walls/floor slabs/roof by `eaves` edge/balconies/stairs/shutters/awnings/partitions/free pieces, shell vs interior), rooms with portals, doors (hinge/yawRad/side/leaf size/outward/rooms), props + placeholder boxes, extra colliders, lights/markers/hide spots/interactables/triggers/audio zones with EntityIds; throws on enterable at off-90° world yaw); verified: vitest prefab-expand → 8 passed; pnpm typecheck clean; biome clean
- 2026-10-30T21:22 s4 done: prefab-builder.ts (buildPoi generator: expand step, one piece built+batched+collided per step (interior pieces get exposure 0), one step per batch finish; runSliced(job, budgetMs, now?, stats?) stops when time spent + the slice's longest step would pass the budget; PoiBuild.stats live object shared with runSliced; disposePoiBuild); content/pois/test-prefab.ts + index.ts written here since the s4 test builds them (s5 adds the showcase); verified: vitest src/game/buildings → 8 files, 149 passed (fake-clock slicing, real-clock smoke, contents, kit error naming, 30° refusal); typecheck, biome, layers clean. Node timing of the test prefab (33 pieces, 3,271 tris, 112 colliders): cold 11.2 ms total / max slice 2.55 / max step 1.69; warm 3–5.5 ms total / max slice 1.8–2.0 / max step 0.27–0.67
- 2026-10-31T01:25 s5 done: `?level=kit` builds poi:test at marker `prefab` [36, 0, −4], yaw −90° (KIT_PREFAB in content/levels/kit.ts; `prefabView` marker) from a `kit.prefab` streaming system (usePrefabShowcase in KitShowcase.tsx: starts once the kit materials exist, runSliced at PREFAB_DEFAULTS.buildBudgetMs = 2, colliders once, one mesh per slot per layer, props via assets.acquireModel as plain models, all imperative, no React state from the frame loop); `__DS__.prefab.stats()` + `__DS__.state().prefab`. To hold 2.5 ms in e2e: the batcher finishes per slot (`slots()`/`finishSlot`, one builder step each), runSliced carries a halving step-cost guess across calls (`stats.stepGuessMs`), stats record `maxStepAt`. e2e kit.spec.ts: prefab completes, slices > 1, maxSliceMs ≤ 2.5 (CI 4), rooms ≥ 2, doors ≥ 2, ray hits the slate roof, no console errors. Measured in e2e (test build, both renderers in parallel): maxSliceMs 1.7–2.3 over 10 runs, steps ≤ ~1.1 ms; dev browser: 3.2–4.6 ms total over 2–3 slices; verified: pnpm check → 117 files / 951 tests passed; playwright kit.spec.ts → 6 passed
- 2026-10-31T01:26 s6 done: Playwright MCP on `pnpm dev --port 5180`: `?level=kit` WebGPU (5 slices, 6.2 ms, slice max 1.8, step max 1.0) and WebGL (3 slices, 4.3 ms, slice max 1.8, step max 0.4), shown with 10 draws and 6 props, 0 console errors on both (warnings: the existing in-play compile hitches, THREE.Clock deprecation); screenshots in .playwright-mcp/ (gitignored): p10-2-prefab-webgpu.png, p10-2-prefab-webgl.png. ARCHITECTURE §10.4 "Prefabs (P10.2)" paragraph added (Node re-measured: 3.6–5.4 ms warm, 11 ms cold with slice max 2.2). verified: pnpm check → layers passed, 117 files / 951 tests passed; dev server stopped
