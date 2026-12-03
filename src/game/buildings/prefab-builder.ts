import { KIT } from '@content/buildings/kit';
import type { KitDef, KitPieceSpec } from '@content/schemas/kit.schema';
import type { PoiPrefab } from '@content/schemas/prefab.schema';
import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import type { ShelterBox } from '@engine/render/shelters';
import { SHELTER_SIDE } from '@engine/render/shelters';
import type { BufferGeometry, Matrix4 } from 'three/webgpu';
import { Box3, Vector3 } from 'three/webgpu';
import { buildKitPiece, pieceTriangles } from './kit';
import { createKitBatcher } from './kit-batcher';
import type { PlacedCollider } from './kit-colliders';
import { placeColliders } from './kit-colliders';
import type { KitGeometry, KitPiece, KitSlot, V3 } from './kit-types';
import type { PoiOrigin, PrefabExpansion } from './prefab-expand';
import { expandPrefab } from './prefab-expand';

/**
 * The POI builder (P10.2, ARCHITECTURE §10.4): a prefab at a world origin → a `PoiBuild` (batched
 * shell and interior geometry per kit slot, world colliders, rooms, doors, props, lights, shelters
 * and the rest), as a generator that does one bounded step per `next()`: the expansion, then one
 * kit piece built and batched per step, then one slot's concatenation per step. `runSliced`
 * drives any such job within a frame budget. Pure: no scene, no physics; P10.3 places the result.
 */

/** Timing of a sliced job, kept by `runSliced` (milliseconds). */
export type SliceStats = {
  /** `runSliced` calls (frames) the job took. */
  slices: number;
  steps: number;
  /** The longest call and the longest single step. */
  maxSliceMs: number;
  maxStepMs: number;
  /** Which step (0-based, over the whole job) was the longest. */
  maxStepAt: number;
  /** Sum of the calls' times. */
  totalMs: number;
  /** `runSliced`'s guess at a step's cost when a call starts: half the last call's longest. */
  stepGuessMs: number;
};

export type PoiBuildStats = SliceStats & {
  pieces: number;
  triangles: number;
  colliders: number;
};

export type PoiBuild = Omit<PrefabExpansion, 'jobs' | 'colliders'> & {
  /** Walls, floors, roofs, balconies, awnings, shutters, stairs, exterior free pieces. */
  readonly shell: Partial<Record<KitSlot, BufferGeometry>>;
  /** Partitions and interior free pieces (P10.3 shows them near only). */
  readonly interior: Partial<Record<KitSlot, BufferGeometry>>;
  /** World frame: every piece's boxes, props' boxes, the prefab's extra boxes. */
  readonly colliders: readonly PlacedCollider[];
  /**
   * What keeps the rain off (P10.5, `engine/render/shelters.ts`): one box per roof and awning
   * piece, kit or free (a verandah's too): the piece's world AABB in plan (overhang included),
   * from its building's ground up to its highest point, with its eaves' height and sides
   * (P10.5b: where drips fall from).
   */
  readonly shelters: readonly ShelterBox[];
  /** The shell's world AABB. */
  readonly bounds: { readonly min: V3; readonly max: V3 };
  /** Live: `runSliced` given the same object finishes filling in the timing. */
  readonly stats: PoiBuildStats;
};

export const createBuildStats = (): PoiBuildStats => ({
  slices: 0,
  steps: 0,
  maxSliceMs: 0,
  maxStepMs: 0,
  maxStepAt: 0,
  totalMs: 0,
  stepGuessMs: 0,
  pieces: 0,
  triangles: 0,
  colliders: 0,
});

/** A piece moved indoors: every face exposure 0 (no rain, moss or streaks; the rooms' wash). */
function indoors(piece: KitPiece): KitPiece {
  const parts: Partial<Record<KitSlot, KitGeometry>> = {};
  for (const [slot, g] of Object.entries(piece.parts) as [KitSlot, KitGeometry][]) {
    parts[slot] = { ...g, exposure: new Float32Array(g.exposure.length) };
  }
  return { ...piece, parts };
}

const _box = new Box3();
const _corner = new Vector3();
const _dir = new Vector3();

/** The kit pieces that shelter what's under them. */
const SHELTER_KINDS: ReadonlySet<string> = new Set(['roof', 'awning']);

/**
 * The sides a roof or awning sheds its water from, as outward normals (x, z) in the piece's frame
 * (`kit-roofs.ts`, `kit-parts.ts`): a gable's two eaves (its ridge runs along x), a lean-to's low
 * edge (z = 0), an awning's front (z = depth); null: every side (a flat roof's drip edge).
 */
function eaveNormals(spec: KitPieceSpec): readonly (readonly [number, number])[] | null {
  if (spec.kind === 'awning') return [[0, 1]];
  if (spec.kind !== 'roof') return null;
  const shape = spec.shape ?? (spec.style === 'rcc' ? 'flat' : 'gable');
  if (shape === 'gable') {
    return [
      [0, -1],
      [0, 1],
    ];
  }
  return shape === 'lean-to' ? [[0, -1]] : null;
}

/** `eaveNormals` turned into the world by `matrix`, as `SHELTER_SIDE` bits (all: not square on). */
export function eaveSides(spec: KitPieceSpec, matrix: Matrix4): number {
  const normals = eaveNormals(spec);
  if (!normals) return SHELTER_SIDE.all;
  let sides = 0;
  for (const [nx, nz] of normals) {
    _dir.set(nx, 0, nz).transformDirection(matrix);
    if (Math.abs(_dir.x) >= 0.9) sides |= _dir.x < 0 ? SHELTER_SIDE.minX : SHELTER_SIDE.maxX;
    else if (Math.abs(_dir.z) >= 0.9) sides |= _dir.z < 0 ? SHELTER_SIDE.minZ : SHELTER_SIDE.maxZ;
    else return SHELTER_SIDE.all;
  }
  return sides;
}

/**
 * A placed piece's shelter box: its world AABB, its bottom at `groundY`; its `eaveY` the piece's
 * lowest point (a pitched roof's eaves, an awning's or a slab's underside) and its `eaves` the
 * sides it sheds water from (`eaveSides`, with `spec`; else all).
 */
export function shelterBox(
  piece: KitPiece,
  matrix: Matrix4,
  groundY: number,
  spec?: KitPieceSpec,
): ShelterBox | null {
  _box.makeEmpty();
  for (const g of Object.values(piece.parts)) {
    const p = g.positions;
    for (let i = 0; i < p.length; i += 3) {
      _box.expandByPoint(_corner.set(p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0).applyMatrix4(matrix));
    }
  }
  if (_box.isEmpty()) return null;
  return {
    min: [_box.min.x, Math.min(groundY, _box.min.y), _box.min.z],
    max: [_box.max.x, _box.max.y, _box.max.z],
    eaveY: _box.min.y,
    eaves: spec ? eaveSides(spec, matrix) : SHELTER_SIDE.all,
  };
}

/**
 * Builds a prefab one step at a time. `stats` collects the build's counts (pass the same object
 * to `runSliced` for the timing); it is the build's `stats`. Throws (from the step that hits it)
 * on a building the kit can't make, naming the prefab and the piece.
 */
export function* buildPoi(
  prefab: PoiPrefab,
  origin: PoiOrigin,
  kit: KitDef = KIT,
  stats: PoiBuildStats = createBuildStats(),
): Generator<void, PoiBuild, void> {
  const e = expandPrefab(prefab, origin, kit);
  yield;
  const shell = createKitBatcher();
  const interior = createKitBatcher();
  const colliders: PlacedCollider[] = [];
  const shelters: ShelterBox[] = [];
  for (const job of e.jobs) {
    let piece: KitPiece;
    try {
      piece = buildKitPiece(job.spec, kit.dims, kit.surfaces);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(`[prefab] ${prefab.id} ${job.label}: ${why}`);
    }
    if (job.layer === 'interior') piece = indoors(piece);
    (job.layer === 'interior' ? interior : shell).add({
      piece,
      matrix: job.matrix,
      groundY: job.groundY,
      ...(job.paint ? { paint: job.paint } : {}),
    });
    for (const c of placeColliders([{ piece, matrix: job.matrix }])) colliders.push(c);
    if (SHELTER_KINDS.has(job.spec.kind)) {
      const shelter = shelterBox(piece, job.matrix, job.groundY, job.spec);
      if (shelter) shelters.push(shelter);
    }
    stats.pieces++;
    stats.triangles += pieceTriangles(piece);
    yield;
  }
  for (const c of e.colliders) colliders.push(c);
  stats.colliders = colliders.length;
  // One slot's concatenation per step, itself in steps of `finishVerticesPerStep` (the paint slot
  // is the biggest).
  const shellGeometry: Partial<Record<KitSlot, BufferGeometry>> = {};
  const interiorGeometry: Partial<Record<KitSlot, BufferGeometry>> = {};
  const finishes = [
    ...shell.slots().map((slot) => [shell, shellGeometry, slot] as const),
    ...interior.slots().map((slot) => [interior, interiorGeometry, slot] as const),
  ];
  for (const [i, [batcher, out, slot]] of finishes.entries()) {
    const geometry = yield* batcher.finishSlotSteps(slot, BUILDINGS_TUNING.finishVerticesPerStep);
    if (geometry) out[slot] = geometry;
    if (i < finishes.length - 1) yield;
  }

  const bounds = new Box3();
  for (const g of Object.values(shellGeometry)) {
    if (g.boundingBox) bounds.union(_box.copy(g.boundingBox));
  }
  if (bounds.isEmpty()) bounds.min.copy(bounds.max.set(origin.x, origin.y, origin.z));
  const { jobs: _jobs, colliders: _extra, ...rest } = e;
  return {
    ...rest,
    shell: shellGeometry,
    interior: interiorGeometry,
    colliders,
    shelters,
    bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    stats,
  };
}

/** Frees a build's geometries (the shell's and the interior's). */
export function disposePoiBuild(build: PoiBuild): void {
  for (const g of Object.values(build.shell)) g.dispose();
  for (const g of Object.values(build.interior)) g.dispose();
}

const defaultNow = (): number => performance.now();

/**
 * Runs a job's steps until it finishes or this call has used `budgetMs`. It always takes one step,
 * and takes another only while the time spent plus the next step's guessed cost fits the budget:
 * the longest step of this call so far, or (with `stats`) of recent calls, the guess halving each
 * call so one slow step doesn't hold every later call to a single step. So a call overruns only
 * when a step costs more than guessed, by at most that step. Records into `stats` when given.
 */
export function runSliced<T>(
  job: Generator<void, T, void>,
  budgetMs: number,
  now: () => number = defaultNow,
  stats?: SliceStats,
): { done: true; value: T } | { done: false } {
  const start = now();
  let last = start;
  let longest = stats ? stats.stepGuessMs : 0;
  for (;;) {
    const r = job.next();
    const t = now();
    const step = t - last;
    last = t;
    longest = Math.max(longest, step);
    if (stats) {
      if (step > stats.maxStepMs) {
        stats.maxStepMs = step;
        stats.maxStepAt = stats.steps;
      }
      stats.steps++;
    }
    const spent = t - start;
    if (r.done || spent + longest > budgetMs) {
      if (stats) {
        stats.stepGuessMs = longest / 2;
        stats.slices++;
        stats.totalMs += spent;
        stats.maxSliceMs = Math.max(stats.maxSliceMs, spent);
      }
      return r.done ? { done: true, value: r.value } : { done: false };
    }
  }
}
