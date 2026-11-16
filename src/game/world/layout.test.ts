import { DEEP_STHAAN_POIS, isDeepSthaan } from '@content/pois/deep-sthaan';
import { WorldLayoutSchema } from '@content/schemas/world.schema';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { createOpenWorld, placeOnTerrain } from './world-level';

type Point = readonly [number, number];

/** Distance from p to the polyline through `points` (x, z; extra components ignored). */
function distanceToPolyline(p: Point, points: readonly (readonly number[])[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    const ax = a[0] ?? 0;
    const az = a[1] ?? 0;
    const dx = (b[0] ?? 0) - ax;
    const dz = (b[1] ?? 0) - az;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p[0] - (ax + t * dx), p[1] - (az + t * dz)));
  }
  return best;
}

const poi = (id: string) => {
  const found = KALAGHAT.pois.find((p) => p.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

const road = (id: string) => {
  const found = KALAGHAT.roads.find((r) => r.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

/** GDD §6.1, the map's coordinates. */
/** A bare level for `placeOnTerrain` (it only adds markers and the spawn). */
const LEVELS_FOR_TEST = {
  id: 'level:test',
  spawn: { position: [0, 0, 0], yawDeg: 0 },
  markers: {},
} as unknown as Parameters<typeof placeOnTerrain>[0];

const GDD_POSITIONS: Readonly<Record<string, Point>> = {
  'poi:bazaar': [0, 0],
  'poi:post-exchange': [70, 40],
  'poi:talkies': [-60, 30],
  'poi:bus-stand': [40, -60],
  'poi:phc-hostel': [-420, 150],
  'poi:mandir': [-160, -260],
  'poi:haveli': [620, 260],
  'poi:baoli': [660, 220],
  'poi:iron-bridge': [380, -250],
  'poi:kaal-ghat': [460, -360],
  'poi:relay-station': [100, 760],
  'poi:staff-quarters': [40, 690],
  'poi:terraces': [-320, -520],
  'poi:landslide-scar': [-600, 420],
  'poi:dhaba': [-860, -720],
  // Not on the GDD's sketch: the Prologue's start on the highway east of the junction (P16.1).
  'poi:barricade': [-735, -698],
  // P16.3: the forest shortcut's clearing between the service road's switchbacks.
  'poi:shortcut': [45, 473],
};

describe('the Kalaghat layout', () => {
  it('places every GDD §6.1 POI at its map coordinates', () => {
    // The Deep Sthaan shrines (P12.4) are roadside save points, placed by the roads (below).
    const places = KALAGHAT.pois.filter((p) => !isDeepSthaan(p.id));
    expect(places.map((p) => p.id).sort()).toEqual(Object.keys(GDD_POSITIONS).sort());
    for (const [id, position] of Object.entries(GDD_POSITIONS)) {
      expect(poi(id).position, id).toEqual(position);
    }
  });

  it('measures heights from the chowk and puts the relay station on the +120 m ridge', () => {
    expect(KALAGHAT.terrain.datum).toEqual([0, 0]);
    expect(poi('poi:bazaar').pad?.heightM).toBe(0);
    expect(poi('poi:relay-station').pad?.heightM).toBe(120);
    const ridge = KALAGHAT.ridges.find((r) => r.id === 'ridge:relay');
    expect(ridge?.crestM).toBeGreaterThanOrEqual(120);
    expect(distanceToPolyline([100, 760], ridge?.points ?? [])).toBeLessThan(20);
  });

  it('is a 2 × 2 km square of 32 × 32 chunks, playable to ±950 m', () => {
    expect((2 * KALAGHAT.halfExtentM) / KALAGHAT.chunkSizeM).toBe(32);
    expect(KALAGHAT.playableHalfExtentM).toBe(950);
  });

  it('starts every road on its POIs', () => {
    for (const r of KALAGHAT.roads) {
      for (const [end, point] of [
        ['from', r.points[0]],
        ['to', r.points[r.points.length - 1]],
      ] as const) {
        const id = r[end];
        if (!id || !point) continue;
        const target = poi(id);
        const reach = target.pad?.radiusM ?? 5;
        const gap = Math.hypot(point[0] - target.position[0], point[1] - target.position[1]);
        expect(gap, `${r.id} ${end} ${id}`).toBeLessThanOrEqual(reach);
      }
    }
  });

  it('brings the old highway from the dhaba junction to the bus stand', () => {
    const highway = road('road:highway');
    expect(highway.kind).toBe('highway');
    expect(highway.from).toBe('poi:dhaba');
    expect(highway.to).toBe('poi:bus-stand');
    expect(KALAGHAT.spawn.poi).toBe('poi:dhaba');
  });

  it('runs the river from the NE, under the iron bridge, past Kaal Ghat, out to the S', () => {
    const { river, playableHalfExtentM: edge } = KALAGHAT;
    const first = river.points[0];
    const last = river.points[river.points.length - 1];
    expect(first?.[0]).toBeGreaterThan(edge);
    expect(first?.[1]).toBeGreaterThan(edge);
    expect(last?.[1]).toBeLessThan(-edge);
    expect(distanceToPolyline([380, -250], river.points)).toBeLessThan(river.widthM / 2);
    // The ghat's pad reaches the water's edge.
    const ghat = poi('poi:kaal-ghat');
    const toWater = distanceToPolyline(ghat.position, river.points) - river.widthM / 2;
    expect(toWater).toBeLessThan((ghat.pad?.radiusM ?? 0) + river.bankM);
    // The ghat road crosses the river at the bridge and nowhere else.
    const ghatRoad = road('road:ghat-road');
    const crossings = ghatRoad.points.filter(
      (p) => distanceToPolyline([p[0], p[1]], river.points) < river.widthM / 2,
    );
    expect(crossings).toEqual([[380, -250]]);
  });

  it('keeps the haveli and baoli above the river, clear of its bed', () => {
    const { river } = KALAGHAT;
    for (const id of ['poi:haveli', 'poi:baoli']) {
      const p = poi(id);
      const clear = distanceToPolyline(p.position, river.points) - river.widthM / 2 - river.bankM;
      expect(clear, id).toBeGreaterThan(p.pad?.radiusM ?? 0);
    }
  });

  it('keeps every road off the river except at the bridge', () => {
    const { river } = KALAGHAT;
    for (const r of KALAGHAT.roads) {
      if (r.id === 'road:ghat-road') continue;
      for (const p of r.points) {
        expect(distanceToPolyline([p[0], p[1]], river.points), r.id).toBeGreaterThan(river.widthM);
      }
    }
  });
});

describe('WorldLayoutSchema', () => {
  const withChange = (change: (world: Record<string, unknown>) => void): unknown => {
    const world = structuredClone(KALAGHAT) as unknown as Record<string, unknown>;
    change(world);
    return world;
  };
  const issues = (input: unknown): string[] => {
    const result = WorldLayoutSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((i) => i.message);
  };

  it('accepts the shipped layout as it stands', () => {
    expect(issues(KALAGHAT)).toEqual([]);
  });

  it('rejects duplicate POIs and POIs outside the playable area', () => {
    const pois = KALAGHAT.pois;
    const first = pois[0];
    expect(issues(withChange((w) => (w.pois = [...pois, first])))).toContain(
      'duplicate POI id poi:bazaar',
    );
    expect(
      issues(
        withChange((w) => (w.pois = [...pois, { ...first, id: 'poi:far', position: [990, 0] }])),
      ),
    ).toContain('poi:far is outside the playable area');
  });

  it('rejects roads and spawns that name unknown POIs', () => {
    const roads = KALAGHAT.roads.map((r, i) => (i === 0 ? { ...r, to: 'poi:nowhere' } : r));
    expect(issues(withChange((w) => (w.roads = roads)))).toContain('unknown POI poi:nowhere');
    expect(issues(withChange((w) => (w.spawn = { poi: 'poi:nowhere', yawDeg: 0 })))).toContain(
      'unknown POI poi:nowhere',
    );
  });

  it('rejects a river bed that rises downstream', () => {
    const river = { ...KALAGHAT.river, points: [...KALAGHAT.river.points, [600, -1100, 0]] };
    expect(issues(withChange((w) => (w.river = river)))).toContain(
      'the river bed rises downstream',
    );
  });

  it('needs a step height on terraces and nowhere else', () => {
    const zone = { biome: 'scar', center: [0, 0], radiusM: 10, blendM: 5, stepM: 2 };
    const zones = [...KALAGHAT.biomes.zones, zone];
    expect(issues(withChange((w) => (w.biomes = { ...KALAGHAT.biomes, zones })))).toContain(
      'terraces, and only terraces, have a step height',
    );
  });

  it('needs a chunk size that divides the world and a playable area inside it', () => {
    expect(issues(withChange((w) => (w.chunkSizeM = 60)))).toContain(
      'the chunk size must divide the world size',
    );
    expect(issues(withChange((w) => (w.playableHalfExtentM = 1100)))).toContain(
      'the playable area must sit inside the world',
    );
  });

  it('rejects an empty ground mix', () => {
    expect(issues(withChange((w) => (w.bankGround = { mud: 0 })))).toContain(
      'a ground mix needs a non-zero weight',
    );
  });

  it('stands each Deep Sthaan on a road verge, level with the road, its mouth to the road', () => {
    const world = createOpenWorld(KALAGHAT);
    const T = world.terrain;
    for (const id of DEEP_STHAAN_POIS) {
      const p = poi(id);
      const [x, z] = p.position;
      // The nearest point of any road's compiled centreline.
      let best = { d: Number.POSITIVE_INFINITY, x: 0, z: 0, half: 0 };
      KALAGHAT.roads.forEach((road, i) => {
        const line = T.roads[i]?.line;
        if (!line) return;
        for (let k = 0; k < line.count; k++) {
          const lx = line.x[k] ?? 0;
          const lz = line.z[k] ?? 0;
          const d = Math.hypot(lx - x, lz - z);
          if (d < best.d) best = { d, x: lx, z: lz, half: road.widthM / 2 };
        }
      });
      // Off the carriageway (the niche is a metre deep), within a few metres of its edge.
      expect(best.d, id).toBeGreaterThan(best.half + 0.8);
      expect(best.d, id).toBeLessThan(best.half + 5);
      expect(Math.abs(T.height(x, z) - T.height(best.x, best.z)), id).toBeLessThan(0.4);
      // Local +z (sin yaw, cos yaw) points at the road.
      const yaw = (p.yawDeg * Math.PI) / 180;
      const facing = (Math.sin(yaw) * (best.x - x) + Math.cos(yaw) * (best.z - z)) / best.d;
      expect(facing, id).toBeGreaterThan(0.95);
      // Its spawn marker stands on the verge before its mouth.
      const level = placeOnTerrain(LEVELS_FOR_TEST, world);
      const m = level.markers[id.slice('poi:'.length)];
      expect(
        m && Math.hypot(m[0] - x - 1.4 * Math.sin(yaw), m[2] - z - 1.4 * Math.cos(yaw)),
        id,
      ).toBeLessThan(1e-6);
    }
  });
});
