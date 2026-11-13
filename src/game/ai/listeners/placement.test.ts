import { LISTENER_PLACEMENTS } from '@content/listeners/placements';
import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';
import { LISTENERS_TUNING } from '@content/tuning/listeners';
import { KALAGHAT } from '@content/world/layout';
import { createOpenWorld } from '@game/world/world-level';
import { describe, expect, it } from 'vitest';
import type { ListenerSet } from './placement';
import {
  buildListenerSet,
  groundAt,
  headTurn,
  nearestRadio,
  POSE_LIE,
  POSE_SIT,
  POSE_STAND,
  poiFrame,
  toLocal,
  toWorld,
  wrapAngle,
} from './placement';

const world = createOpenWorld(KALAGHAT);
const build = (seed = KALAGHAT.seed): ListenerSet =>
  buildListenerSet({
    layout: KALAGHAT,
    terrain: world.terrain,
    prefabs: POI_PREFABS,
    placements: LISTENER_PLACEMENTS,
    tuning: LISTENERS_TUNING,
    seed,
  });
const set = build();
const group = (id: string) => {
  const g = set.groups.find((x) => x.id === id);
  if (!g) throw new Error(`no group ${id}`);
  return g;
};

describe('POI frames', () => {
  it('turns POI-local points onto the world as the prefabs are placed, and back', () => {
    // The dhaba is turned 180°: local (−10, −20) lands at (−850, −700).
    const f = poiFrame(-860, -720, 5, 180);
    const [x, z] = toWorld(f, -10, -20);
    expect(x).toBeCloseTo(-850, 6);
    expect(z).toBeCloseTo(-700, 6);
    const [lx, lz] = toLocal(f, x, z);
    expect(lx).toBeCloseTo(-10, 6);
    expect(lz).toBeCloseTo(-20, 6);
    const q = poiFrame(3, 4, 0, 90);
    // Yaw 90: local +x goes to world −z, local +z to +x (three's rotation about +y).
    expect(toWorld(q, 1, 0)[1]).toBeCloseTo(3, 6);
    expect(toWorld(q, 0, 1)[0]).toBeCloseTo(4, 6);
  });

  it('stands on a raised floor inside it, else on the terrain', () => {
    const f = poiFrame(100, 50, 2, 90);
    const floors = [{ frame: f, x0: -1, z0: -1, x1: 1, z1: 1, y: 2.6 }];
    expect(groundAt(floors, () => 2, 100.5, 50.5)).toBe(2.6);
    expect(groundAt(floors, () => 2, 103, 50)).toBe(2);
  });
});

describe('the crowd as placed', () => {
  it('peoples the three POIs by hand and the town by fills: a few hundred', () => {
    const g = group('poi:dhaba');
    expect(g.to - g.from).toBe(18);
    expect(group('poi:bazaar').to - group('poi:bazaar').from).toBe(30);
    expect(group('poi:mandir').to - group('poi:mandir').from).toBe(12);
    expect(group('area:chowk').to - group('area:chowk').from).toBeGreaterThanOrEqual(20);
    expect(set.count).toBeGreaterThan(250);
    expect(set.count).toBeLessThan(700);
  });

  it('places hand placements through their POI frame, on their floor', () => {
    // The dhaba's first seat: local (−7.8, 0.02, −21.7) facing +z, turned 180° → facing −z.
    const i = group('poi:dhaba').from;
    const dhaba = world.terrain.height(-860, -720);
    expect(set.x[i]).toBeCloseTo(-860 + 7.8, 4);
    expect(set.z[i]).toBeCloseTo(-720 + 21.7, 4);
    expect(set.y[i]).toBeCloseTo(dhaba + 0.02, 4);
    expect(Math.abs(wrapAngle((set.face[i] ?? 0) - Math.PI))).toBeLessThan(1e-5);
    expect(set.pose[i]).toBe(POSE_SIT);
    const poses = new Set(Array.from(set.pose));
    expect(poses).toEqual(new Set([POSE_STAND, POSE_SIT, POSE_LIE]));
  });

  it('keeps the mandir asleep: its devotees never wake', () => {
    const g = group('poi:mandir');
    for (let i = g.from; i < g.to; i++) expect(set.wakes[i]).toBe(0);
    const d = group('poi:dhaba');
    expect(set.wakes[d.from]).toBe(1);
  });

  it('is deterministic per seed, and another seed moves the fills but not the hand placements', () => {
    const again = build();
    expect(Array.from(again.x)).toEqual(Array.from(set.x));
    const other = build(7);
    const road = group('road:highway-dhaba');
    const moved = Array.from(other.x.slice(road.from, road.from + 5));
    expect(moved).not.toEqual(Array.from(set.x.slice(road.from, road.from + 5)));
    const d = group('poi:dhaba');
    expect(other.x[d.from]).toBe(set.x[d.from]);
  });

  it('stands every fill on the ground, off the carriageways, clear of buildings and markers', () => {
    const prefabs: Readonly<Record<string, PoiPrefab | undefined>> = POI_PREFABS;
    const prefabbed = KALAGHAT.pois.filter((p) => prefabs[p.id]);
    for (const g of set.groups) {
      if (g.id.startsWith('poi:')) continue;
      expect(g.to - g.from, g.id).toBeGreaterThan(0);
      for (let i = g.from; i < g.to; i++) {
        const x = set.x[i] ?? 0;
        const z = set.z[i] ?? 0;
        expect(set.y[i]).toBeCloseTo(
          groundAt(set.floors, (gx, gz) => world.terrain.height(gx, gz), x, z),
          4,
        );
        for (const poi of prefabbed) {
          const prefab = prefabs[poi.id];
          if (!prefab) continue;
          const f = poiFrame(poi.position[0], poi.position[1], 0, poi.yawDeg);
          // POI markers (spawns) keep a few metres clear.
          expect(Math.hypot(x - f.x, z - f.z), `${g.id} at the ${poi.id} marker`).toBeGreaterThan(
            prefab.markers.approach ? 0 : LISTENER_PLACEMENTS.spawnClearM - 1e-6,
          );
          for (const b of prefab.buildings) {
            const [bx, bz] = toWorld(f, b.position[0], b.position[2]);
            const [lx, lz] = toLocal(poiFrame(bx, bz, 0, poi.yawDeg + b.yawDeg), x, z);
            const inside = lx > 0 && lx < b.footprint[0] && lz > 0 && lz < b.footprint[1];
            expect(inside, `${g.id} inside ${poi.id}/${b.id}`).toBe(false);
          }
        }
      }
    }
  });

  it('collects the prefabs radios: Bhola`s, and the radio shop`s sets', () => {
    expect(set.radios.length / 3).toBeGreaterThanOrEqual(10);
    // The nearest radio to the dhaba's hall is Bhola's on the rack (local x −11.67, z −21.5).
    const r = nearestRadio(set.radios, -860 + 7, -720 + 21);
    expect(set.radios[r * 3]).toBeCloseTo(-860 + 11.67, 2);
    // Nearest to the chowk is in the radio shop (x 9.6 … 14.6, z 11 … 17).
    const b = nearestRadio(set.radios, 3, 0);
    expect(set.radios[b * 3]).toBeGreaterThan(9.5);
    expect(set.radios[b * 3 + 2]).toBeGreaterThan(10.9);
  });
});

describe('heads', () => {
  it('turn toward the radio, within the neck`s reach', () => {
    const max = (115 * Math.PI) / 180;
    // Facing +z, a radio due east (+x): a quarter turn.
    expect(headTurn(0, 0, 0, 5, 0, max)).toBeCloseTo(Math.PI / 2, 6);
    // Due west: −90°.
    expect(headTurn(0, 0, 0, -5, 0, max)).toBeCloseTo(-Math.PI / 2, 6);
    // Straight behind: as far as the neck goes.
    expect(Math.abs(headTurn(0, 0, 0, 0.001, -5, max))).toBeCloseTo(max, 6);
    expect(nearestRadio(new Float32Array(0), 0, 0)).toBe(-1);
  });
});
