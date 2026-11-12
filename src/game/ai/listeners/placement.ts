import type {
  AreaFill,
  ListenerFloor,
  ListenerPlacements,
  ListenerPose,
  RoadFill,
} from '@content/listeners/schema';
import type { PoiPrefab } from '@content/pois';
import type { WorldLayout } from '@content/schemas/world.schema';
import type { ListenersTuning } from '@content/tuning/listeners';
import type { Rng, Terrain, TerrainRoadLine } from '@engine/procgen';
import { createRng, createTerrainFeatures } from '@engine/procgen';

/**
 * Where the Listeners stand (P14.6): the content's hand placements (POI frames) and seeded fills
 * (world frame) turned into one crowd of typed arrays, the radios their heads turn to and the
 * raised floors they walk on. Pure: the terrain and the prefabs come in.
 *
 * Facing (`face`, radians): the body faces (sin face, cos face) in x, z, so 0 is +z. (The player's
 * yaw is the other way round: 0 faces −z.)
 */

/** Pose codes in the crowd (and the shader's instance data). */
export const POSE_CODE: Readonly<Record<ListenerPose, number>> = { stand: 0, sit: 1, lie: 2 };
export const POSE_STAND = 0;
export const POSE_SIT = 1;
export const POSE_LIE = 2;

/** A POI's frame in the world: its origin on the terrain and its yaw. */
export type PoiFrame = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cos: number;
  readonly sin: number;
  readonly yawRad: number;
};

export function poiFrame(x: number, z: number, y: number, yawDeg: number): PoiFrame {
  const yawRad = (yawDeg * Math.PI) / 180;
  return { x, y, z, yawRad, cos: Math.cos(yawRad), sin: Math.sin(yawRad) };
}

/** A POI-local (x, z) in the world (three's rotation about +y, as the prefabs are placed). */
export function toWorld(f: PoiFrame, lx: number, lz: number): [number, number] {
  return [f.x + lx * f.cos + lz * f.sin, f.z - lx * f.sin + lz * f.cos];
}

/** A world (x, z) in the POI's frame. */
export function toLocal(f: PoiFrame, x: number, z: number): [number, number] {
  const dx = x - f.x;
  const dz = z - f.z;
  return [dx * f.cos - dz * f.sin, dx * f.sin + dz * f.cos];
}

/** A raised floor in the world: its rectangle in its POI's frame, its height in the world's. */
export type WorldFloor = {
  readonly frame: PoiFrame;
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly y: number;
};

/** The ground a shade stands on at (x, z): the highest raised floor there, else the terrain. */
export function groundAt(
  floors: readonly WorldFloor[],
  height: (x: number, z: number) => number,
  x: number,
  z: number,
): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const f of floors) {
    const dx = x - f.frame.x;
    const dz = z - f.frame.z;
    const lx = dx * f.frame.cos - dz * f.frame.sin;
    const lz = dx * f.frame.sin + dz * f.frame.cos;
    if (lx >= f.x0 && lx <= f.x1 && lz >= f.z0 && lz <= f.z1 && f.y > best) best = f.y;
  }
  return best === Number.NEGATIVE_INFINITY ? height(x, z) : best;
}

/** The crowd as placed: index i across every array is one Listener. */
export type ListenerSet = {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly face: Float32Array;
  readonly pose: Uint8Array;
  readonly scale: Float32Array;
  readonly width: Float32Array;
  /** 0–1, seeded: the shader's hunch and the cloth's ragged hem vary with it. */
  readonly variant: Float32Array;
  /** 0: never wakes for the broadcast (the mandir's). */
  readonly wakes: Uint8Array;
  /** Index ranges by where they came from: `poi:dhaba`, `area:chowk`, `road:highway-dhaba`. */
  readonly groups: readonly { readonly id: string; readonly from: number; readonly to: number }[];
  /** Radios' positions, x y z per radio. */
  readonly radios: Float32Array;
  readonly floors: readonly WorldFloor[];
};

type Draft = {
  x: number;
  y: number;
  z: number;
  face: number;
  pose: number;
  scale: number;
  width: number;
  variant: number;
  wakes: boolean;
};

const DEG = Math.PI / 180;

/** The angle wrapped into (−π, π]. */
export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  else if (r <= -Math.PI) r += Math.PI * 2;
  return r;
}

/** The facing that looks from (x, z) toward (tx, tz). */
export function faceToward(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(tx - x, tz - z);
}

/** The index of the nearest radio (x y z triples) to (x, z), or −1 with none. */
export function nearestRadio(radios: Float32Array, x: number, z: number): number {
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0; i < radios.length; i += 3) {
    const d = ((radios[i] ?? 0) - x) ** 2 + ((radios[i + 2] ?? 0) - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i / 3;
    }
  }
  return best;
}

/** How far a head facing `face` at (x, z) turns toward (rx, rz), within ±`maxRad`. */
export function headTurn(
  face: number,
  x: number,
  z: number,
  rx: number,
  rz: number,
  maxRad: number,
): number {
  const rel = wrapAngle(faceToward(x, z, rx, rz) - face);
  return Math.max(-maxRad, Math.min(maxRad, rel));
}

export type PlacementInput = {
  readonly layout: WorldLayout;
  readonly terrain: Terrain;
  readonly prefabs: Readonly<Record<string, PoiPrefab | undefined>>;
  readonly placements: ListenerPlacements;
  readonly tuning: ListenersTuning;
  readonly seed: number;
};

type Footprint = { readonly frame: PoiFrame; readonly w: number; readonly d: number };

/**
 * Builds the crowd: every POI's hand placements, then the area fills, then the road fills (each
 * fill its own seeded stream, so changing one leaves the others where they were).
 */
export function buildListenerSet(input: PlacementInput): ListenerSet {
  const { layout, terrain, prefabs, placements, tuning } = input;
  const drafts: Draft[] = [];
  const groups: { id: string; from: number; to: number }[] = [];
  const radios: number[] = [];
  const floors: WorldFloor[] = [];
  const footprints: Footprint[] = [];
  /** Spots fills keep clear of: x, z, radius. */
  const clearings: [number, number, number][] = [];
  const v = tuning.variety;

  const frames = new Map<string, PoiFrame>();
  for (const poi of layout.pois) {
    const [x, z] = poi.position;
    const frame = poiFrame(x, z, terrain.height(x, z), poi.yawDeg);
    frames.set(poi.id, frame);
    const prefab = prefabs[poi.id];
    // The POI's own marker (a spawn): its approach, or its centre.
    const approach = prefab?.markers.approach?.position;
    const [ax, az] = toWorld(frame, approach?.[0] ?? 0, approach?.[2] ?? 0);
    clearings.push([ax, az, placements.spawnClearM]);
    if (!prefab) continue;
    for (const b of prefab.buildings) {
      const [bx, bz] = toWorld(frame, b.position[0], b.position[2]);
      footprints.push({
        frame: poiFrame(bx, bz, frame.y, poi.yawDeg + b.yawDeg),
        w: b.footprint[0],
        d: b.footprint[1],
      });
    }
    for (const m of Object.values(prefab.markers)) {
      const [mx, mz] = toWorld(frame, m.position[0], m.position[2]);
      clearings.push([mx, mz, placements.markerClearM]);
    }
    const addRadio = (p: readonly number[]): void => {
      const [rx, rz] = toWorld(frame, p[0] ?? 0, p[2] ?? 0);
      radios.push(rx, frame.y + (p[1] ?? 0), rz);
    };
    for (const prop of prefab.props) {
      if (prop.asset.startsWith('mdl/radio-') && !prop.asset.startsWith('mdl/radio-parts')) {
        addRadio(prop.position);
      }
    }
    for (const it of prefab.interactables) if (it.kind === 'radio') addRadio(it.position);
  }

  // Hand placements, in their POI's frame.
  for (const group of placements.pois) {
    const frame = frames.get(group.poi);
    if (!frame) continue;
    const rng = createRng('listeners', input.seed, group.poi);
    const from = drafts.length;
    for (const f of group.floors) floors.push(toWorldFloor(frame, f));
    for (const r of group.radios) {
      const [rx, rz] = toWorld(frame, r[0], r[2]);
      radios.push(rx, frame.y + r[1], rz);
    }
    for (const [pose, lx, ly, lz, faceDeg] of group.listeners) {
      const [x, z] = toWorld(frame, lx, lz);
      drafts.push({
        x,
        y: frame.y + ly,
        z,
        face: wrapAngle(faceDeg * DEG + frame.yawRad),
        pose: POSE_CODE[pose],
        scale: rng.range(v.adult[0], v.adult[1]),
        width: rng.range(v.width[0], v.width[1]),
        variant: rng.next(),
        wakes: group.wakes,
      });
    }
    groups.push({ id: group.poi, from, to: drafts.length });
  }

  const features = createTerrainFeatures(terrain.spec);
  const limit = layout.halfExtentM - 50;
  /** May a fill stand a shade at (x, z)? */
  const clear = (
    x: number,
    z: number,
    avoid: readonly { at: readonly number[]; radiusM: number }[],
  ) => {
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    for (const a of avoid) {
      if (Math.hypot(x - (a.at[0] ?? 0), z - (a.at[1] ?? 0)) < a.radiusM) return false;
    }
    for (const [cx, cz, r] of clearings) if (Math.hypot(x - cx, z - cz) < r) return false;
    const m = placements.footprintMarginM;
    for (const fp of footprints) {
      const [bx, bz] = toLocal(fp.frame, x, z);
      if (bx > -m && bx < fp.w + m && bz > -m && bz < fp.d + m) return false;
    }
    terrain.features(x, z, features);
    for (let i = 0; i < terrain.roads.length; i++) {
      const road = terrain.roads[i] as TerrainRoadLine;
      if ((features.roadDistanceM[i] ?? Number.POSITIVE_INFINITY) < road.widthM / 2 + 0.3) {
        return false;
      }
    }
    for (let i = 0; i < terrain.channels.length; i++) {
      const ch = terrain.channels[i];
      const d = features.channelDistanceM[i] ?? Number.POSITIVE_INFINITY;
      if (ch && d < ch.widthM / 2 + 2) return false;
    }
    return true;
  };
  const ground = (x: number, z: number): number =>
    groundAt(floors, (gx, gz) => terrain.height(gx, gz), x, z);
  const person = (rng: Rng, x: number, z: number, face: number, wakes: boolean, child: boolean) => {
    drafts.push({
      x,
      y: ground(x, z),
      z,
      face: wrapAngle(face),
      pose: POSE_STAND,
      scale: child ? rng.range(v.child[0], v.child[1]) : rng.range(v.adult[0], v.adult[1]),
      width: rng.range(v.width[0], v.width[1]),
      variant: rng.next(),
      wakes,
    });
  };

  for (const area of placements.areas) {
    const from = drafts.length;
    fillArea(
      area,
      createRng('listeners', input.seed, 'area', area.id),
      clear,
      person,
      v.childShare,
    );
    groups.push({ id: `area:${area.id}`, from, to: drafts.length });
  }

  for (const fill of placements.roads) {
    const index = layout.roads.findIndex((r) => r.id === fill.road);
    const road = terrain.roads[index];
    if (!road) throw new Error(`[listeners] unknown road ${fill.road}`);
    const from = drafts.length;
    const rng = createRng('listeners', input.seed, 'road', fill.id);
    fillRoad(fill, road, rng, placements.vergeMaxStepM, terrain, clear, person, v.childShare);
    groups.push({ id: `road:${fill.id}`, from, to: drafts.length });
  }

  const n = drafts.length;
  const set = {
    count: n,
    x: new Float32Array(n),
    y: new Float32Array(n),
    z: new Float32Array(n),
    face: new Float32Array(n),
    pose: new Uint8Array(n),
    scale: new Float32Array(n),
    width: new Float32Array(n),
    variant: new Float32Array(n),
    wakes: new Uint8Array(n),
    groups,
    radios: new Float32Array(radios),
    floors,
  };
  drafts.forEach((d, i) => {
    set.x[i] = d.x;
    set.y[i] = d.y;
    set.z[i] = d.z;
    set.face[i] = d.face;
    set.pose[i] = d.pose;
    set.scale[i] = d.scale;
    set.width[i] = d.width;
    set.variant[i] = d.variant;
    set.wakes[i] = d.wakes ? 1 : 0;
  });
  return set;
}

function toWorldFloor(frame: PoiFrame, f: ListenerFloor): WorldFloor {
  return { frame, x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, y: frame.y + f.y };
}

type Clear = (
  x: number,
  z: number,
  avoid: readonly { at: readonly number[]; radiusM: number }[],
) => boolean;
type Person = (
  rng: Rng,
  x: number,
  z: number,
  face: number,
  wakes: boolean,
  child: boolean,
) => void;

/** Rejection-sampled standing shades in a disc, spaced, turned toward a point. */
function fillArea(area: AreaFill, rng: Rng, clear: Clear, person: Person, childShare: number) {
  const placed: [number, number][] = [];
  const tries = area.count * 15;
  for (let t = 0; t < tries && placed.length < area.count; t++) {
    const r = area.radiusM * Math.sqrt(rng.next());
    const a = rng.next() * Math.PI * 2;
    const x = area.center[0] + Math.cos(a) * r;
    const z = area.center[1] + Math.sin(a) * r;
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < area.spacingM)) continue;
    if (!clear(x, z, area.avoid)) continue;
    placed.push([x, z]);
    const face =
      faceToward(x, z, area.toward[0], area.toward[1]) + rng.range(-1, 1) * area.jitterDeg * DEG;
    person(rng, x, z, face, area.wakes, rng.chance(childShare));
  }
}

/**
 * Groups on both verges of a road where it passes within the fill's radius: a group about every
 * `spacingM` per side, its members a step apart along the verge, facing the road.
 */
function fillRoad(
  fill: RoadFill,
  road: TerrainRoadLine,
  rng: Rng,
  maxStepM: number,
  terrain: Terrain,
  clear: Clear,
  person: Person,
  childShare: number,
) {
  const line = road.line;
  const edge = road.widthM / 2 + road.shoulderM;
  let i = 0;
  for (
    let s = rng.next() * fill.spacingM;
    s < line.lengthM;
    s += fill.spacingM * rng.range(0.6, 1.4)
  ) {
    while (i < line.count - 2 && (line.s[i + 1] ?? 0) < s) i++;
    const ax = line.x[i] ?? 0;
    const az = line.z[i] ?? 0;
    const dx = (line.x[i + 1] ?? ax) - ax;
    const dz = (line.z[i + 1] ?? az) - az;
    const len = Math.hypot(dx, dz) || 1;
    const t = Math.min(1, Math.max(0, (s - (line.s[i] ?? 0)) / len));
    const px = ax + dx * t;
    const pz = az + dz * t;
    if (Math.hypot(px - fill.near[0], pz - fill.near[1]) > fill.radiusM) continue;
    const roadY = (road.heights[i] ?? 0) * (1 - t) + (road.heights[i + 1] ?? 0) * t;
    const tx = dx / len;
    const tz = dz / len;
    for (const side of [-1, 1]) {
      // Not every stretch of verge: gaps keep the groups from reading as a pattern.
      if (rng.chance(0.25)) continue;
      const members = rng.int(1, fill.groupMax + 1);
      const out = edge + rng.range(fill.verge[0], fill.verge[1]);
      for (let m = 0; m < members; m++) {
        const along = (m - (members - 1) / 2) * rng.range(0.7, 1.2);
        const off = out + rng.range(0, 0.6);
        // The left normal is (−tz, tx).
        const x = px - tz * side * off + tx * along;
        const z = pz + tx * side * off + tz * along;
        if (!clear(x, z, fill.avoid)) continue;
        if (Math.abs(terrain.height(x, z) - roadY) > maxStepM) continue;
        // Facing the road (back along the normal), give or take.
        const face = Math.atan2(tz * side, -tx * side) + rng.range(-1, 1) * fill.jitterDeg * DEG;
        person(rng, x, z, face, fill.wakes, m > 0 && rng.chance(childShare * 2));
      }
    }
  }
}
