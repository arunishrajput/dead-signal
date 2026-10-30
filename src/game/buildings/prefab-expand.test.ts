import { KIT } from '@content/buildings/kit';
import type { PoiPrefabInput } from '@content/schemas/prefab.schema';
import { PoiPrefabSchema } from '@content/schemas/prefab.schema';
import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildKitPiece } from './kit';
import type { PieceJob, PoiOrigin } from './prefab-expand';
import { expandPrefab } from './prefab-expand';

const T = KIT.dims.wallM;
const F = KIT.dims.frame.faceM;
const H = KIT.dims.storeyM;

/** A 6 × 4 m two-storey house (ground floor a room with a partition) and a small shop. */
const INPUT: PoiPrefabInput = {
  id: 'prefab:small',
  poi: 'poi:small',
  buildings: [
    {
      id: 'house',
      position: [0, 0, 0],
      footprint: [6, 4],
      storeys: [
        {
          enterable: true,
          floor: 'wood',
          openings: {
            front: [
              { kind: 'door', x: 2.5, width: 1 },
              { kind: 'window', x: 4.5, width: 1, awning: true },
            ],
            back: [{ kind: 'window', x: 1, width: 1 }],
          },
          partitions: [
            {
              from: [3, 0],
              to: [3, 4],
              openings: [{ kind: 'door', x: 1.5, width: 0.9, door: { hinge: 'right' } }],
            },
          ],
        },
        {
          openings: {
            front: [
              { kind: 'door', x: 2.5, width: 1, door: { id: 'upstairs', state: 'locked' } },
              { kind: 'door', x: 4.5, width: 1, door: { state: 'none' } },
            ],
          },
        },
      ],
      roof: { style: 'tin' },
      paint: { color: '#86a9c2', peel: 0.3 },
      balconies: [{ storey: 1, edge: 'front', x: 2, width: 2, depth: 1 }],
      stairs: [{ storey: 0, edge: 'back', x: 1 }],
    },
    {
      id: 'shop',
      position: [8, 0, 0],
      footprint: [4, 3],
      storeys: [
        {
          openings: {
            front: [{ kind: 'shopfront', x: 0.5, width: 3, rolling: 0.5, awning: true }],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to' },
      paint: { color: '#9cc3a8', peel: 0.5 },
    },
  ],
  pieces: [
    { spec: { kind: 'pillar', height: 3 }, position: [1, 0, 5] },
    { spec: { kind: 'slab', width: 2, depth: 2, outdoor: true }, position: [0, 0.15, 5] },
    { spec: { kind: 'slab', width: 1, depth: 1 }, position: [1, 0.8, 1], interior: true },
  ],
  props: [
    { id: 'cot', asset: 'mdl/charpai-01', position: [1, 0, 1], yawDeg: 90, scale: 2 },
    { asset: 'mdl/tin-trunk-01', position: [2, 0, 1], collider: 'none' },
  ],
  lights: [{ id: 'bulb', position: [1.5, 2.6, 2], kind: 'bulb' }],
  markers: { door: { position: [3, 0, 5], yawDeg: 180 } },
  hideSpots: [{ id: 'cot', kind: 'under-charpai', position: [1, 0, 1] }],
  triggers: [{ id: 'step-in', center: [3, 1, 2], half: [0.5, 1, 0.5] }],
  colliders: [{ center: [0, 0.5, 7], half: [3, 0.5, 0.1], surface: 'stone' }],
};
const PREFAB = PoiPrefabSchema.parse(INPUT);
const NONE: PoiOrigin = { x: 0, y: 0, z: 0, yawDeg: 0 };
/** Turned a quarter: POI-local (x, z) lands at world (100 + z, −50 − x). */
const QUARTER: PoiOrigin = { x: 100, y: 5, z: -50, yawDeg: 90 };

const count = (jobs: readonly PieceJob[], kind: string) =>
  jobs.filter((j) => j.spec.kind === kind).length;
const apply = (j: PieceJob | undefined, x: number, y: number, z: number) => {
  if (!j) throw new Error('no job');
  return new Vector3(x, y, z).applyMatrix4(j.matrix);
};

describe('expandPrefab', () => {
  it('turns storeys into walls, floors and a roof, and the rest into pieces', () => {
    const { jobs } = expandPrefab(PREFAB, NONE);
    // House: 2 storeys × (4 walls + a floor) + a partition, a roof, a balcony, a flight.
    // Shop: 4 walls, a floor, a roof, the shutter. Awnings: the house window, the shopfront.
    expect(count(jobs, 'wall')).toBe(8 + 1 + 4);
    expect(count(jobs, 'slab')).toBe(2 + 1 + 2);
    expect(count(jobs, 'roof')).toBe(2);
    expect(count(jobs, 'balcony')).toBe(1);
    expect(count(jobs, 'stairs')).toBe(1);
    expect(count(jobs, 'shutter')).toBe(1);
    expect(count(jobs, 'awning')).toBe(2);
    expect(count(jobs, 'pillar')).toBe(1);
    expect(jobs.filter((j) => j.layer === 'interior').map((j) => j.label)).toEqual([
      'house/0/p0',
      'piece 2',
    ]);
    // Every job is a piece the kit builds.
    for (const j of jobs) expect(() => buildKitPiece(j.spec), j.label).not.toThrow();
  });

  it('runs back and front walls past the corners and fits the sides between', () => {
    const { jobs } = expandPrefab(PREFAB, NONE);
    const wall = (label: string) => jobs.find((j) => j.label === label);
    const back = wall('house/0/back');
    const left = wall('house/0/left');
    expect(back?.spec).toMatchObject({
      width: 6,
      extendStart: T / 2,
      extendEnd: T / 2,
      plinth: true,
    });
    expect(left?.spec).toMatchObject({ width: 4, extendStart: -T / 2, extendEnd: -T / 2 });
    expect(wall('house/1/back')?.spec).toMatchObject({ plinth: false });
    // The back wall starts at the footprint's (0, 0) corner; the left one at (0, 4), heading −z.
    expect(apply(back, 0, 0, 0).toArray()).toEqual([0, 0, 0]);
    const l0 = apply(left, 0, 0, 0);
    const l1 = apply(left, 4, 0, 0);
    expect([l0.x, l0.z, l1.x, l1.z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 4, 0, 0]);
    // The upper storey's walls stand on the slab between them.
    expect(apply(wall('house/1/front'), 0, 0, 0).y).toBeCloseTo(H, 9);
    expect(apply(wall('house/1/floor'), 0, 0, 0).y).toBeCloseTo(H, 9);
    expect(wall('house/0/floor')?.spec).toMatchObject({ kind: 'slab', top: 'wood' });
  });

  it('lays a lean-to low at the front, and a flight up the back wall', () => {
    const { jobs } = expandPrefab(PREFAB, NONE);
    const roof = jobs.find((j) => j.label === 'shop/roof');
    // The roof's low edge (its z = 0) along the shop's front (z = 3), 8 m along x.
    const low = apply(roof, 0, 0, 0);
    expect([low.x, low.y, low.z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([12, H, 3]);
    const stairs = jobs.find((j) => j.label === 'house/stairs 0');
    const rise = H;
    const run = rise * 1.5;
    // The top of the flight, in the middle of its width: along the back wall, outside it.
    const top = apply(stairs, 0.5, rise, run);
    expect(top.x).toBeCloseTo(1 + run, 6);
    expect(top.y).toBeCloseTo(rise, 6);
    expect(top.z).toBeCloseTo(-T / 2 - 0.5, 6);
  });

  it('hangs a door at its world hinge and heading under a quarter-turned POI', () => {
    const { doors } = expandPrefab(PREFAB, QUARTER);
    const front = doors.find((d) => d.id === 'poi:small/door:house-0-front-0');
    // Hinged on the left from outside: the wall's far end, x = 3.5 − frame, of a front wall
    // running −x from (6, 4): POI-local (2.5 + F, 0, 4) → world (104, 5, −52.5 − F).
    expect(front?.hinge[0]).toBeCloseTo(104, 6);
    expect(front?.hinge[1]).toBeCloseTo(5, 6);
    expect(front?.hinge[2]).toBeCloseTo(-52.5 - F, 6);
    // The front faces POI +z, world +x; the closed leaf runs from the hinge along −z.
    expect(front?.outward[0]).toBeCloseTo(1, 6);
    expect(front?.yawRad).toBeCloseTo(Math.PI / 2, 6);
    const leafDir = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), front?.yawRad ?? 0);
    expect(leafDir.z).toBeCloseTo(-1, 6);
    expect(front?.width).toBeCloseTo(1 - 2 * F, 9);
    expect(front?.height).toBeCloseTo(KIT.dims.door.height - F, 9);
    expect(front?.state).toBe('closed');
    expect(front?.rooms).toEqual(['poi:small/room:house-0']);
  });

  it('names doors stably, skips open doorways and joins partition doors to their room', () => {
    const { doors } = expandPrefab(PREFAB, NONE);
    expect(doors.map((d) => [d.id, d.state, d.side, d.rooms.length])).toEqual([
      ['poi:small/door:house-0-front-0', 'closed', 'left', 1],
      ['poi:small/door:house-0-p0-0', 'closed', 'right', 1],
      ['poi:small/door:upstairs', 'locked', 'left', 0],
    ]);
    // The partition runs +z from (3, 0): a right hinge sits at its start, 1.5 + F along it.
    const inner = doors[1];
    expect(inner?.hinge[0]).toBeCloseTo(3, 6);
    expect(inner?.hinge[2]).toBeCloseTo(1.5 + F, 6);
  });

  it('boxes an enterable storey inside its walls, floor to ceiling, with its openings', () => {
    const { rooms } = expandPrefab(PREFAB, QUARTER);
    expect(rooms.map((r) => r.id)).toEqual(['poi:small/room:house-0']);
    const room = rooms[0];
    const h = T / 2;
    // POI-local x ∈ [h, 6 − h], z ∈ [h, 4 − h] → world x = 100 + z, z = −50 − x.
    expect(room?.min[0]).toBeCloseTo(100 + h, 6);
    expect(room?.max[0]).toBeCloseTo(104 - h, 6);
    expect(room?.min[2]).toBeCloseTo(-56 + h, 6);
    expect(room?.max[2]).toBeCloseTo(-50 - h, 6);
    expect(room?.min[1]).toBeCloseTo(5 + 0.02, 6);
    expect(room?.max[1]).toBeCloseTo(5 + H - KIT.dims.slabM, 6);
    expect(room?.reverb).toBe('room');
    expect(room?.portals.map((p) => p.kind)).toEqual(['window', 'door', 'window']);
    const door = room?.portals[1];
    // The door's cut: centred 3 m along the front (POI x 3, z 4), 1.05 m up.
    expect(door?.center[0]).toBeCloseTo(104, 6);
    expect(door?.center[1]).toBeCloseTo(5 + KIT.dims.door.height / 2, 6);
    expect(door?.center[2]).toBeCloseTo(-53, 6);
    expect(door?.outward[0]).toBeCloseTo(1, 6);
    expect(door?.frameM).toBe(F);
  });

  it('refuses an enterable building at a yaw off the right angles', () => {
    expect(() => expandPrefab(PREFAB, { ...NONE, yawDeg: 45 })).toThrow(
      /building "house" has enterable storeys at a world yaw of 45°.*multiple of 90°/,
    );
    // The shop alone (not enterable) may stand at any angle; 45° + 45° is a right angle.
    const shop = PoiPrefabSchema.parse({ ...INPUT, buildings: [INPUT.buildings?.[1]] });
    expect(() => expandPrefab(shop, { ...NONE, yawDeg: 45 })).not.toThrow();
    const turned = PoiPrefabSchema.parse({
      ...INPUT,
      buildings: [{ ...INPUT.buildings?.[0], yawDeg: 45 }],
    });
    expect(() => expandPrefab(turned, { ...NONE, yawDeg: 45 })).not.toThrow();
  });

  it('places props, their placeholder boxes and the rest in world space with EntityIds', () => {
    const e = expandPrefab(PREFAB, QUARTER);
    expect(e.props.map((p) => p.id)).toEqual(['poi:small/prop:cot', undefined]);
    const m = e.props[0]?.matrix;
    if (!m) throw new Error('no prop');
    const cot = new Vector3().setFromMatrixPosition(m);
    expect(cot.toArray().map((v) => Math.round(v * 1e6) / 1e6)).toEqual([101, 5, -51]);
    // One prop box (the trunk has none) and the extra wall: a 0.5 m cube × 2, on the floor.
    expect(e.colliders).toHaveLength(2);
    const box = e.colliders[0];
    expect(box?.half).toEqual([0.5, 0.5, 0.5]);
    expect(box?.center[1]).toBeCloseTo(5.5, 6);
    expect(e.lights[0]).toMatchObject({ id: 'poi:small/light:bulb', on: true, interior: true });
    expect(e.lights[0]?.position[0]).toBeCloseTo(102, 6);
    expect(e.markers.door).toMatchObject({ id: 'poi:small/marker:door', yawDeg: 270 });
    expect(e.hideSpots[0]).toMatchObject({ id: 'poi:small/hide:cot', kind: 'under-charpai' });
    expect(e.triggers[0]?.id).toBe('poi:small/trigger:step-in');
    expect(e.triggers[0]?.center[2]).toBeCloseTo(-53, 6);
  });
});
