import type { RoadsideDef, SignDef, VehicleDef } from '@content/schemas/roadside.schema';
import type { RoadsideTuning } from '@content/tuning/roadside';
import type { Point3, TerrainRoadLine } from '@engine/procgen';
import { createTerrainFeatures } from '@engine/procgen';
import type { Milestone } from './roads';
import { frameAt, yawFacing } from './roads';
import type { OpenWorld } from './world-level';

/** An electric pole: its foot and yaw (the crossarm, the model's +x, across the road). */
export type PolePlace = {
  readonly road: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
};

/** One wire between two insulators, with its sag at mid-span. */
export type WireSpan = { readonly a: Point3; readonly b: Point3; readonly sagM: number };

/**
 * A crash barrier along a road edge: its foot line (3 floats a point, `stepM` apart along the
 * road) and the outward horizontal direction at each point (2 floats: x, z).
 */
export type BarrierRun = {
  readonly road: string;
  readonly side: 1 | -1;
  readonly points: Float32Array;
  readonly outs: Float32Array;
};

/** A board placed on the ground: its foot (the board's bottom centre at ground level) and yaw. */
export type BoardPlace = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The face (+z of the board) turned this far about +y. */
  readonly yaw: number;
};

export type SignPlace = BoardPlace & {
  readonly def: SignDef;
  /** The lines with `{km}` filled in. */
  readonly lines: readonly string[];
};

/** The painted face of a kilometre stone: centre of the face, facing the road. */
export type PlaquePlace = BoardPlace & {
  readonly road: string;
  readonly lines: readonly string[];
};

export type VehiclePlace = BoardPlace & {
  readonly def: VehicleDef;
  /** The ground's normal under it (x, z; y follows). */
  readonly nx: number;
  readonly nz: number;
};

export type RoadsidePlan = {
  readonly poles: readonly PolePlace[];
  readonly spans: readonly WireSpan[];
  readonly barriers: readonly BarrierRun[];
  readonly signs: readonly SignPlace[];
  readonly plaques: readonly PlaquePlace[];
  readonly vehicles: readonly VehiclePlace[];
};

/**
 * Lays out the roadside furniture (P5.7, ARCHITECTURE §10.2) on the compiled terrain: a power
 * line along the roads that carry one (a pole every `spacingM` beyond the shoulder, skipped where
 * the ground steps away from the road, over water or on another road; wires between neighbours),
 * crash barriers where the ground falls away beyond the edge, the authored signs and vehicles at
 * their places along their roads, and a painted face on each kilometre stone. Pure.
 */
export function planRoadside(
  world: OpenWorld,
  milestones: readonly Milestone[],
  def: RoadsideDef,
  tuning: RoadsideTuning,
): RoadsidePlan {
  const { terrain, layout } = world;
  const roadOf = (id: string): { road: TerrainRoadLine; k: number } | null => {
    const k = layout.roads.findIndex((r) => r.id === id);
    const road = terrain.roads[k];
    return road ? { road, k } : null;
  };
  const features = createTerrainFeatures(terrain.spec);
  /** Clear of every road's carriageway and shoulders, and of the water. */
  const clear = (x: number, z: number, marginM: number): boolean => {
    terrain.features(x, z, features);
    for (let j = 0; j < terrain.roads.length; j++) {
      const r = terrain.roads[j];
      const d = features.roadDistanceM[j] ?? Number.POSITIVE_INFINITY;
      if (r && d < r.widthM / 2 + r.shoulderM + marginM) return false;
    }
    for (let j = 0; j < terrain.channels.length; j++) {
      const c = terrain.channels[j];
      const d = features.channelDistanceM[j] ?? Number.POSITIVE_INFINITY;
      if (c && d < c.widthM / 2 + marginM) return false;
    }
    return true;
  };

  const poles: PolePlace[] = [];
  const spans: WireSpan[] = [];
  for (const [id, { side }] of Object.entries(tuning.poles.roads)) {
    const found = roadOf(id);
    if (!found) continue;
    const { road } = found;
    const p = tuning.poles;
    const off = road.widthM / 2 + road.shoulderM + p.offsetM;
    let previous: PolePlace | null = null;
    for (let s = p.spacingM / 2; s < road.line.lengthM; s += p.spacingM) {
      const f = frameAt(road, s);
      const x = f.x + side * f.rx * off;
      const z = f.z + side * f.rz * off;
      const y = terrain.height(x, z);
      if (Math.abs(y - f.y) > p.maxStepM || !clear(x, z, 0.3)) continue;
      // The crossarm (+x) across the road: +x turned by yaw is (cos, −sin).
      const pole = { road: id, x, y, z, yaw: Math.atan2(-f.rz, f.rx) };
      poles.push(pole);
      if (previous && Math.hypot(x - previous.x, z - previous.z) <= p.maxSpanM) {
        for (const attach of p.attach) {
          const a = attachPoint(previous, attach);
          const b = attachPoint(pole, attach);
          const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          spans.push({ a, b, sagM: tuning.wires.sag * len });
        }
      }
      previous = pole;
    }
  }

  const barriers: BarrierRun[] = [];
  for (const id of tuning.barriers.roads) {
    const found = roadOf(id);
    if (!found) continue;
    for (const side of [1, -1] as const) {
      barriers.push(...placeBarriers(world, found, id, side, tuning.barriers));
    }
  }

  const signs: SignPlace[] = [];
  for (const sign of def.signs) {
    const found = roadOf(sign.road);
    if (!found) continue;
    const at = alongRoad(world, found.road, sign);
    const yaw =
      sign.facing === 'ahead'
        ? yawFacing(-at.tx, -at.tz)
        : sign.facing === 'back'
          ? yawFacing(at.tx, at.tz)
          : yawFacing(-sign.side * at.rx, -sign.side * at.rz);
    const km = formatKm(found.road.line.lengthM - at.s);
    const lines = sign.lines.map((l) => l.text.replaceAll('{km}', km));
    signs.push({ def: sign, x: at.x, y: at.y, z: at.z, yaw, lines });
  }

  const plaques: PlaquePlace[] = [];
  for (const stone of milestones) {
    const dest = def.destinations[stone.road];
    if (!stone.km || !dest) continue;
    plaques.push({
      road: stone.road,
      x: stone.x,
      y: stone.y,
      z: stone.z,
      yaw: stone.yaw,
      lines: [dest.hi, dest.en, formatKm(stone.toEndM)],
    });
  }

  const vehicles: VehiclePlace[] = [];
  for (const vehicle of def.vehicles) {
    const found = roadOf(vehicle.road);
    if (!found) continue;
    const at = alongRoad(world, found.road, vehicle);
    const yaw = yawFacing(at.tx, at.tz) + (vehicle.yawDeg * Math.PI) / 180;
    const h = (dx: number, dz: number): number => terrain.height(at.x + dx, at.z + dz);
    // The ground's normal over the vehicle's footprint (±2 m).
    const gx = (h(2, 0) - h(-2, 0)) / 4;
    const gz = (h(0, 2) - h(0, -2)) / 4;
    const len = Math.hypot(gx, 1, gz);
    vehicles.push({ def: vehicle, x: at.x, y: at.y, z: at.z, yaw, nx: -gx / len, nz: -gz / len });
  }

  return { poles, spans, barriers, signs, plaques, vehicles };
}

/** An insulator's groove in world space for a pole. */
function attachPoint(pole: PolePlace, local: Point3): Point3 {
  const c = Math.cos(pole.yaw);
  const s = Math.sin(pole.yaw);
  return [
    pole.x + local[0] * c + local[2] * s,
    pole.y + local[1],
    pole.z - local[0] * s + local[2] * c,
  ];
}

/** "2", "1.5", "0.5": half kilometres, as road signs show them. */
function formatKm(m: number): string {
  const km = Math.max(0.5, Math.round((m / 1000) * 2) / 2);
  return Number.isInteger(km) ? `${km}` : km.toFixed(1);
}

/** A placement's spot along its road: out from the shoulder's edge, on the ground. */
function alongRoad(
  world: OpenWorld,
  road: TerrainRoadLine,
  at: { readonly atM: number; readonly side: 1 | -1; readonly offsetM: number },
) {
  const length = road.line.lengthM;
  const s = Math.min(length, Math.max(0, at.atM < 0 ? length + at.atM : at.atM));
  const f = frameAt(road, s);
  const off = road.widthM / 2 + road.shoulderM + at.offsetM;
  const x = f.x + at.side * f.rx * off;
  const z = f.z + at.side * f.rz * off;
  return { ...f, s, x, z, y: world.terrain.height(x, z) };
}

/**
 * Barrier runs on one side of a road: on the valley side where the ground beyond the barrier line
 * falls away (and more than it does across the road), or at a cliff; not at junctions (another
 * road near) and not where the shoulder itself is missing (a bridge gap, whose railing comes with
 * its POI). Runs are
 * joined across single gaps, extended at both ends and dropped when short.
 */
function placeBarriers(
  world: OpenWorld,
  found: { road: TerrainRoadLine; k: number },
  id: string,
  side: 1 | -1,
  t: RoadsideTuning['barriers'],
): BarrierRun[] {
  const { terrain } = world;
  const { road, k } = found;
  const features = createTerrainFeatures(terrain.spec);
  const edge = road.widthM / 2 + t.offsetM;
  const n = Math.floor(road.line.lengthM / t.stepM);
  const valid = new Uint8Array(n);
  const danger = new Uint8Array(n);
  const spots: { x: number; y: number; z: number; ox: number; oz: number }[] = [];
  for (let i = 0; i < n; i++) {
    const f = frameAt(road, (i + 0.5) * t.stepM);
    const ox = side * f.rx;
    const oz = side * f.rz;
    const x = f.x + ox * edge;
    const z = f.z + oz * edge;
    const y = terrain.height(x, z);
    spots.push({ x, y, z, ox, oz });
    let ok = y > f.y - 0.5;
    if (ok) {
      terrain.features(x, z, features);
      for (let j = 0; j < terrain.roads.length && ok; j++) {
        const other = terrain.roads[j];
        const d = features.roadDistanceM[j] ?? Number.POSITIVE_INFINITY;
        if (j !== k && other && d < other.widthM / 2 + other.shoulderM + 1) ok = false;
      }
    }
    valid[i] = ok ? 1 : 0;
    const drop = y - terrain.height(x + ox * t.lookM, z + oz * t.lookM);
    // The same drop across the road, from the other edge.
    const ax = f.x - ox * edge;
    const az = f.z - oz * edge;
    const across = terrain.height(ax, az) - terrain.height(ax - ox * t.lookM, az - oz * t.lookM);
    const valley = drop > t.dropM && drop - across > t.valleyM;
    danger[i] = ok && (valley || drop > t.cliffM) ? 1 : 0;
  }
  // Join across one-sample gaps, then extend over valid ground.
  for (let i = 1; i < n - 1; i++) {
    if (!danger[i] && danger[i - 1] && danger[i + 1] && valid[i]) danger[i] = 1;
  }
  const grow = Math.round(t.extendM / t.stepM);
  const marked = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!danger[i]) continue;
    for (let j = Math.max(0, i - grow); j <= Math.min(n - 1, i + grow); j++) {
      if (valid[j]) marked[j] = 1;
    }
  }
  const runs: BarrierRun[] = [];
  let i = 0;
  while (i < n) {
    if (!marked[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && marked[j]) j++;
    if ((j - i) * t.stepM >= t.minRunM) {
      const points = new Float32Array((j - i) * 3);
      const outs = new Float32Array((j - i) * 2);
      for (let q = i; q < j; q++) {
        const p = spots[q];
        if (!p) continue;
        points.set([p.x, p.y, p.z], (q - i) * 3);
        outs.set([p.ox, p.oz], (q - i) * 2);
      }
      runs.push({ road: id, side, points, outs });
    }
    i = j;
  }
  return runs;
}
