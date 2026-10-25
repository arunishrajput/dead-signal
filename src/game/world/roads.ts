import type { RoadKind } from '@content/schemas/world.schema';
import type { RoadTuning } from '@content/tuning/roads';
import { ROAD_TUNING } from '@content/tuning/roads';
import type { RibbonPiece, TerrainRoadLine } from '@engine/procgen';
import { createRibbonBuilder, createTerrainFeatures } from '@engine/procgen';
import type { OpenWorld } from './world-level';

/** A milestone on a road's verge: feet position, facing the road (yaw about y, radians). */
export type Milestone = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** A kilometre stone (the big, painted one), else a small stone. */
  readonly km: boolean;
  readonly road: string;
  /** Distance left to the road's end, m (the stone's number, P5.7). */
  readonly toEndM: number;
};

/** One kerb block: its base centre, yaw along the road, and which paint. */
export type KerbBlock = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly paint: 0 | 1;
};

export type RoadPlan = {
  /** Ribbon pieces per kind of road that has a look; one piece per chunk per kind. */
  readonly ribbons: readonly { readonly kind: RoadKind; readonly pieces: readonly RibbonPiece[] }[];
  readonly milestones: readonly Milestone[];
  readonly kerbs: readonly KerbBlock[];
};

type StripKeep = (i: number) => boolean;

/**
 * Lays out the road network on the compiled terrain (ARCHITECTURE §10.2, P5.1): a ribbon per road
 * whose kind has a look, crowned and lifted just above the graded carriageway, cut into chunk
 * pieces; milestones along the kinds that have them; kerb blocks round tight curves. Pure: the
 * main thread runs it once per world, and tests run it headless.
 *
 * Clips: a road stops `junctionOverlapM` inside the paved edge of a road laid before it (the
 * earlier road's ribbon covers the junction), and leaves a gap where the ground falls away under
 * it (a bridge, built with its POI in P10).
 */
export function planRoads(world: OpenWorld, tuning: RoadTuning = ROAD_TUNING): RoadPlan {
  const { terrain, layout } = world;
  const roads = terrain.roads;
  const features = createTerrainFeatures(terrain.spec);
  const grid = { halfExtentM: layout.halfExtentM, chunkSizeM: layout.chunkSizeM };
  const builders = new Map<RoadKind, ReturnType<typeof createRibbonBuilder>>();
  const milestones: Milestone[] = [];
  const kerbs: KerbBlock[] = [];

  roads.forEach((road, k) => {
    const def = layout.roads[k];
    if (!def) return;
    const look = tuning.looks[def.kind];
    const keep = stripKeep(world, road, k, features, tuning);
    if (look) {
      let builder = builders.get(def.kind);
      if (!builder) {
        builder = createRibbonBuilder(grid);
        builders.set(def.kind, builder);
      }
      const halfWidthM = road.widthM / 2;
      builder.add(road.line, road.heights, {
        halfWidthM,
        marginM: tuning.ribbon.marginM,
        camberM: tuning.ribbon.crossFall * halfWidthM,
        liftM: tuning.ribbon.liftM,
        divisions: tuning.ribbon.divisions,
        keep,
      });
    }
    if (tuning.milestoneKinds.includes(def.kind)) {
      milestones.push(...placeMilestones(world, road, def.id, keep, tuning));
    }
    if (tuning.kerbKinds.includes(def.kind)) kerbs.push(...placeKerbs(world, road, keep, tuning));
  });

  const ribbons = [...builders.entries()].map(([kind, builder]) => ({
    kind,
    pieces: builder.build(),
  }));
  return { ribbons, milestones, kerbs };
}

/** Which strips (point i to i + 1) of road `k` get a ribbon (see `planRoads`). */
function stripKeep(
  world: OpenWorld,
  road: TerrainRoadLine,
  k: number,
  features: ReturnType<typeof createTerrainFeatures>,
  tuning: RoadTuning,
): StripKeep {
  const { terrain } = world;
  const { line, heights } = road;
  const half = road.widthM / 2;
  /** The ground under the paved corners at point i holds the road up (no bridge gap there). */
  const grounded = new Uint8Array(line.count);
  for (let i = 0; i < line.count; i++) {
    const f = frameAt(road, line.s[i] ?? 0);
    const x = line.x[i] ?? 0;
    const z = line.z[i] ?? 0;
    const floor = (heights[i] ?? 0) - tuning.ribbon.bridgeGapM;
    grounded[i] =
      terrain.height(x, z) > floor &&
      terrain.height(x + f.rx * half, z + f.rz * half) > floor &&
      terrain.height(x - f.rx * half, z - f.rz * half) > floor
        ? 1
        : 0;
  }
  const keep = new Uint8Array(Math.max(0, line.count - 1));
  for (let i = 0; i < line.count - 1; i++) {
    const x = 0.5 * ((line.x[i] ?? 0) + (line.x[i + 1] ?? 0));
    const z = 0.5 * ((line.z[i] ?? 0) + (line.z[i + 1] ?? 0));
    let ok = grounded[i] === 1 && grounded[i + 1] === 1;
    if (ok && k > 0) {
      terrain.features(x, z, features);
      for (let j = 0; j < k; j++) {
        const earlier = terrain.roads[j];
        const d = features.roadDistanceM[j] ?? Number.POSITIVE_INFINITY;
        if (earlier && d < earlier.widthM / 2 - tuning.ribbon.junctionOverlapM) ok = false;
      }
    }
    keep[i] = ok ? 1 : 0;
  }
  return (i) => keep[i] === 1;
}

/** The point at arc length `s`, its tangent and the right-hand normal (y up). */
export function frameAt(road: TerrainRoadLine, s: number) {
  const { line, heights } = road;
  let i = 0;
  while (i < line.count - 2 && (line.s[i + 1] ?? 0) < s) i++;
  const s0 = line.s[i] ?? 0;
  const s1 = line.s[i + 1] ?? s0;
  const t = s1 > s0 ? Math.min(1, Math.max(0, (s - s0) / (s1 - s0))) : 0;
  const x0 = line.x[i] ?? 0;
  const z0 = line.z[i] ?? 0;
  const dx = (line.x[i + 1] ?? x0) - x0;
  const dz = (line.z[i + 1] ?? z0) - z0;
  const len = Math.hypot(dx, dz) || 1;
  const y0 = heights[i] ?? 0;
  return {
    segment: i,
    x: x0 + dx * t,
    z: z0 + dz * t,
    y: y0 + ((heights[i + 1] ?? y0) - y0) * t,
    tx: dx / len,
    tz: dz / len,
    // Right of travel: forward × up.
    rx: -dz / len,
    rz: dx / len,
  };
}

/** Yaw (about +y) that turns an object's +z face towards direction (dx, dz). */
export const yawFacing = (dx: number, dz: number): number => Math.atan2(dx, dz);

function placeMilestones(
  world: OpenWorld,
  road: TerrainRoadLine,
  id: string,
  keep: StripKeep,
  tuning: RoadTuning,
): Milestone[] {
  const m = tuning.milestones;
  const length = road.line.lengthM;
  const out: Milestone[] = [];
  for (let n = 1; n * m.spacingM < length - m.spacingM / 2; n++) {
    const s = n * m.spacingM;
    const f = frameAt(road, s);
    if (!keep(f.segment)) continue;
    const km = n % m.kmEvery === 0;
    const depth = km ? m.km.depthM : m.small.depthM;
    // On the right-hand verge, its broad face towards the road.
    const off = road.widthM / 2 + m.offsetM + depth / 2;
    const x = f.x + f.rx * off;
    const z = f.z + f.rz * off;
    out.push({
      x,
      y: world.terrain.height(x, z),
      z,
      yaw: yawFacing(-f.rx, -f.rz),
      km,
      road: id,
      toEndM: length - s,
    });
  }
  return out;
}

function placeKerbs(
  world: OpenWorld,
  road: TerrainRoadLine,
  keep: StripKeep,
  tuning: RoadTuning,
): KerbBlock[] {
  const kerb = tuning.kerbs;
  const { line } = road;
  const n = line.count;
  if (n < 3) return [];
  // Signed curvature per point over the window: the turn between the tangents either side over
  // the distance between them (positive turning right).
  const curvature = new Float64Array(n);
  let w = 1;
  while (w < n && (line.s[w] ?? 0) - (line.s[0] ?? 0) < kerb.windowM / 2) w++;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w);
    const b = Math.min(n - 1, i + w);
    if (b - a < 2) continue;
    const ax = (line.x[a + 1] ?? 0) - (line.x[a] ?? 0);
    const az = (line.z[a + 1] ?? 0) - (line.z[a] ?? 0);
    const bx = (line.x[b] ?? 0) - (line.x[b - 1] ?? 0);
    const bz = (line.z[b] ?? 0) - (line.z[b - 1] ?? 0);
    // Turn angle; positive when b points to the right of a (towards a's right-hand normal).
    const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    curvature[i] = turn / Math.max(1e-6, (line.s[b] ?? 0) - (line.s[a] ?? 0));
  }
  const tight = (i: number): boolean => Math.abs(curvature[i] ?? 0) > 1 / kerb.curveRadiusM;
  // Runs of tight points, extended, as arc-length ranges with the curve's direction.
  const runs: { from: number; to: number; sign: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (!tight(i)) continue;
    let j = i;
    let sum = 0;
    while (j < n && tight(j)) sum += curvature[j++] ?? 0;
    const from = Math.max(0, (line.s[i] ?? 0) - kerb.extendM);
    const to = Math.min(line.lengthM, (line.s[j - 1] ?? 0) + kerb.extendM);
    if (to - from >= kerb.minRunM) runs.push({ from, to, sign: Math.sign(sum) });
    i = j;
  }
  const out: KerbBlock[] = [];
  for (const run of runs) {
    let paint: 0 | 1 = 0;
    for (let s = run.from; s + kerb.blockM.length <= run.to; s += kerb.pitchM) {
      const f = frameAt(road, s + kerb.blockM.length / 2);
      if (!keep(f.segment)) continue;
      // The outside of the curve: turning right (positive) puts it on the left.
      const side = run.sign > 0 ? -1 : 1;
      const off = road.widthM / 2 + kerb.offsetM + kerb.blockM.width / 2;
      const x = f.x + f.rx * off * side;
      const z = f.z + f.rz * off * side;
      out.push({ x, y: world.terrain.height(x, z), z, yaw: yawFacing(f.tx, f.tz), paint });
      paint = paint === 0 ? 1 : 0;
    }
  }
  return out;
}
