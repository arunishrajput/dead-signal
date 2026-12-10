import { TEST_PREFAB } from '@content/pois/test-prefab';
import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import { createLightManager } from '@engine/render/light-manager';
import { createShelters, SHELTER_SIDE } from '@engine/render/shelters';
import { createAmbientVolumes } from '@game/atmosphere/ambient-volumes';
import type { V3 } from '@game/buildings/kit-types';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import { buildPoi, disposePoiBuild } from '@game/buildings/prefab-builder';
import type { PrefabDoor, PrefabLight, PrefabRoom } from '@game/buildings/prefab-expand';
import { Frustum, Matrix4, PerspectiveCamera } from 'three/webgpu';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createPoiInterior,
  hashId,
  kelvinToLinear,
  lampDef,
  lampFlicker,
  lampGlowGeometry,
  nearestPortal,
  portalFade,
  portalView,
  roomAt,
  roomPortals,
  roomVolume,
  setGlow,
} from './poi-interiors';

const T = BUILDINGS_TUNING.interiors;

function drain<R>(job: Generator<void, R, void>): R {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

// The test prefab at the origin, unturned: the house's front (+z) wall on z = 5, the shop at x 10.
const BUILD: PoiBuild = drain(buildPoi(TEST_PREFAB, { x: 0, y: 0, z: 0, yawDeg: 0 }));
afterAll(() => disposePoiBuild(BUILD));

/** A camera at `eye` looking at `at`, and its frustum (WebGL clip space: the tests don't care). */
function view(
  eye: V3,
  at: V3,
  fovDeg = 70,
): { eye: { x: number; y: number; z: number }; frustum: Frustum } {
  const camera = new PerspectiveCamera(fovDeg, 16 / 9, 0.1, 500);
  camera.position.set(...eye);
  camera.lookAt(...at);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  return { eye: { x: eye[0], y: eye[1], z: eye[2] }, frustum };
}

describe('kelvinToLinear', () => {
  it('is near white at 6600 K and warmer below, the brightest channel 1', () => {
    const white = kelvinToLinear(6600);
    expect(white[0]).toBe(1);
    expect(white[1]).toBeGreaterThan(0.95);
    expect(white[2]).toBeGreaterThan(0.95);
    const bulb = kelvinToLinear(2700);
    expect(bulb[0]).toBe(1);
    expect(bulb[1]).toBeCloseTo(0.385, 2);
    expect(bulb[2]).toBeCloseTo(0.096, 2);
    // A flame has no blue at all.
    expect(kelvinToLinear(1900)[2]).toBe(0);
    const tube = kelvinToLinear(5000);
    expect(tube[2]).toBeGreaterThan(bulb[2]);
    expect(tube[2]).toBeLessThan(tube[1]);
  });
});

describe('rooms', () => {
  it('become ambient volumes naming their reverb', () => {
    expect(BUILD.rooms).toHaveLength(3);
    const room = BUILD.rooms[0] as PrefabRoom;
    const v = roomVolume(room, T);
    expect(v.min).toBe(room.min);
    expect(v.max).toBe(room.max);
    expect(v.ambient).toBe(T.ambient);
    expect(v.reverb).toBe('room');
    expect(T.ambient).toBeLessThan(0.5);
  });

  it('hold a point within their margin', () => {
    const house = BUILD.rooms.findIndex((r) => r.id === 'poi:test/room:house-0');
    expect(house).toBeGreaterThanOrEqual(0);
    expect(roomAt(BUILD.rooms, 2, 1.5, 2.5, 0)).toBe(house);
    // In the front doorway (the wall's outside face is z 5.115): only with the margin.
    expect(roomAt(BUILD.rooms, 3.5, 1, 5.05, 0)).toBe(-1);
    expect(roomAt(BUILD.rooms, 3.5, 1, 5.05, 0.4)).toBe(house);
    expect(roomAt(BUILD.rooms, 3.5, 1, 8, 0.4)).toBe(-1);
    // The upper storey.
    expect(BUILD.rooms[roomAt(BUILD.rooms, 2, 4.5, 2.5, 0)]?.id).toBe('poi:test/room:house-1');
  });
});

describe('roomPortals', () => {
  const portals = roomPortals(BUILD.rooms, BUILD.doors, T.doorMatchM);

  it('lists every outside opening of every room, doors matched to their leaves', () => {
    // House 7 + 7, shop 3 (the shed isn't enterable: no room, no portals).
    expect(portals).toHaveLength(17);
    const doors = portals.filter((p) => p.kind === 'door');
    expect(doors.map((p) => p.door).sort()).toEqual(
      [
        'poi:test/door:house-1-front-0',
        'poi:test/door:house-1-right-0',
        'poi:test/door:house-front',
        'poi:test/door:shop-back',
      ].sort(),
    );
    const front = doors.find((p) => p.door === 'poi:test/door:house-front');
    expect(front?.center[0]).toBeCloseTo(3.5, 6);
    expect(front?.outward[2]).toBeCloseTo(1, 6);
    // Windows and the shopfront have no door: always see-through.
    expect(portals.filter((p) => p.kind !== 'door').every((p) => p.door === null)).toBe(true);
  });

  it('leaves a doorway without a leaf open', () => {
    const room: PrefabRoom = {
      id: 'r',
      building: 'b',
      min: [0, 0, 0],
      max: [4, 3, 4],
      reverb: 'room',
      portals: [
        { kind: 'door', center: [2, 1, 4], width: 1, height: 2, outward: [0, 0, 1], frameM: 0 },
      ],
    };
    expect(roomPortals([room], [], T.doorMatchM)[0]?.door).toBeNull();
    // A leaf 0.5 m along the wall belongs to another opening.
    const far: PrefabDoor = {
      id: 'd',
      hinge: [2, 0, 4],
      yawRad: 0,
      side: 'right',
      width: 0.9,
      height: 2,
      state: 'closed',
      outward: [0, 0, 1],
      rooms: ['r'],
    };
    expect(roomPortals([room], [far], T.doorMatchM)[0]?.door).toBeNull();
    const own = { ...far, hinge: [1.55, 0, 4] as V3 };
    expect(roomPortals([room], [own], T.doorMatchM)[0]?.door).toBe('d');
  });
});

describe('portal view', () => {
  const portals = roomPortals(BUILD.rooms, BUILD.doors, T.doorMatchM);
  const front = portals.find((p) => p.door === 'poi:test/door:house-front');
  if (!front) throw new Error('no front door portal');
  const open = () => false;
  const shut = () => true;

  it('sees a portal from in front, within range, in view', () => {
    const { eye, frustum } = view([3.5, 1.6, 15], [3.5, 1.5, 5]);
    expect(portalView(front, eye, frustum, T.portalM, 0)).toBeCloseTo(Math.hypot(10, 0.6), 1);
    // Out of range.
    const far = view([3.5, 1.6, 40], [3.5, 1.5, 5]);
    expect(portalView(front, far.eye, far.frustum, T.portalM, 0)).toBe(Infinity);
  });

  it('not from behind its wall, nor while looking away', () => {
    const behind = view([3.5, 1.6, 2], [3.5, 1.5, 10]);
    expect(portalView(front, behind.eye, behind.frustum, T.portalM, 0)).toBe(Infinity);
    const away = view([3.5, 1.6, 15], [3.5, 1.5, 30]);
    expect(portalView(front, away.eye, away.frustum, T.portalM, 0)).toBe(Infinity);
  });

  it('lets the margin catch a portal just off the edge of the view', () => {
    // 10 m out, looking 40° to the side through a 30° (vertical) view: the door's sphere sits
    // ~1.3 m past the frustum's side.
    const look = (40 * Math.PI) / 180;
    const edge = view(
      [3.5, 1.6, 15],
      [3.5 + 10 * Math.sin(look), 1.6, 15 - 10 * Math.cos(look)],
      30,
    );
    expect(portalView(front, edge.eye, edge.frustum, T.portalM, 0)).toBe(Infinity);
    expect(portalView(front, edge.eye, edge.frustum, T.portalM, 2)).toBeLessThan(T.portalM);
  });

  it('skips shut doors but always sees through windows', () => {
    const onlyDoor = [front];
    const { eye, frustum } = view([3.5, 1.6, 15], [3.5, 1.5, 5]);
    expect(nearestPortal(onlyDoor, eye, frustum, shut, T.portalM, 0)).toBe(Infinity);
    expect(nearestPortal(onlyDoor, eye, frustum, open, T.portalM, 0)).toBeLessThan(11);
    expect(nearestPortal(portals, eye, frustum, shut, T.portalM, 0)).toBeLessThan(11);
  });

  it('fades the interior out over the last metres of the range', () => {
    expect(portalFade(0, 25, 4)).toBe(1);
    expect(portalFade(21, 25, 4)).toBe(1);
    expect(portalFade(23, 25, 4)).toBeCloseTo(0.5, 9);
    expect(portalFade(25, 25, 4)).toBe(0);
    expect(portalFade(Infinity, 25, 4)).toBe(0);
  });
});

describe('lamps', () => {
  const bulb = BUILD.lights.find((l) => l.kind === 'bulb') as PrefabLight;
  const tube = BUILD.lights.find((l) => l.kind === 'tube') as PrefabLight;

  it('take their preset, the prefab’s values winning', () => {
    let inside = false;
    let inRoom = false;
    const def = lampDef(
      bulb,
      T,
      () => inside,
      () => inRoom,
    );
    // The prefab's colour (#ffd9a0) and range, the preset's candela, a downward spot.
    expect(def.color[0]).toBeCloseTo(1, 6);
    expect(def.color[2]).toBeLessThan(def.color[1]);
    expect(def.rangeM).toBe(6);
    expect(def.intensity).toBe(T.lamps.bulb.candela);
    expect(def.direction).toEqual([0, -1, 0]);
    expect(def.angle).toBeLessThanOrEqual(Math.PI / 2);
    expect(def.shadow).toBe(true);
    expect(def.seed).toBe(hashId(bulb.id));
    expect(def.flicker).toEqual({ kind: 'steady' });
    // Below the streetlights' priority (1) until the player is inside.
    expect(def.priority).toBe(T.priority.outside);
    expect(T.priority.outside).toBeLessThan(1);
    inside = true;
    expect(def.priority).toBe(T.priority.inside);
    // In its own room: above the POI's other rooms' lamps (P10.5b: the shadowed slots first).
    inRoom = true;
    expect(def.priority).toBe(T.priority.room);
    expect(T.priority.room).toBeGreaterThan(T.priority.inside);
  });

  it('reach less far unshadowed while the camera is out of their room (P10.5b)', () => {
    let inRoom = false;
    const def = lampDef(
      bulb,
      T,
      () => false,
      () => inRoom,
    );
    expect(def.bareRangeM).toBeCloseTo(def.rangeM * T.bareRangeShare, 9);
    inRoom = true;
    expect(def.bareRangeM).toBe(def.rangeM);
    // An outdoor lamp keeps its range and the outside priority.
    const verandah = lampDef(
      { ...bulb, interior: false },
      T,
      () => false,
      () => false,
    );
    expect(verandah.bareRangeM).toBe(verandah.rangeM);
    expect(verandah.priority).toBe(T.priority.outside);
  });

  it('light the haze from inside their room only, outdoor lamps always (P10.5b)', () => {
    let inRoom = false;
    const def = lampDef(
      bulb,
      T,
      () => false,
      () => inRoom,
    );
    expect(bulb.interior).toBe(true);
    expect(def.haze).toBe(false);
    inRoom = true;
    expect(def.haze).toBe(true);
    const verandah = lampDef(
      { ...bulb, interior: false },
      T,
      () => false,
      () => false,
    );
    expect(verandah.haze).toBe(true);
  });

  it('flicker as much as the prefab says', () => {
    expect(lampFlicker(T.lamps.bulb, 0)).toEqual({ kind: 'steady' });
    const tubeFlicker = lampFlicker(T.lamps.tube, tube.flicker);
    expect(tubeFlicker.kind).toBe('buzz');
    if (tubeFlicker.kind !== 'buzz') return;
    const [d0, d1] = T.lamps.tube.flicker.depth;
    expect(tubeFlicker.depth).toBeCloseTo(d0 + (d1 - d0) * 0.3, 9);
    // Lanterns waver even unflickered; their colour comes from the temperature.
    expect(lampFlicker(T.lamps.lantern).kind).toBe('buzz');
    const lantern = lampDef(
      { ...bulb, kind: 'lantern', color: undefined } as PrefabLight,
      T,
      () => false,
    );
    expect(lantern.color[2]).toBe(0);
    expect(lantern.shadow).toBe(false);
  });

  it('glow: bulbs and tubes in one 16-bit mesh, flames not', () => {
    const lantern: PrefabLight = { ...bulb, id: 'l', kind: 'lantern' };
    const glow = lampGlowGeometry([bulb, lantern, tube], 0, T);
    if (!glow) throw new Error('no glow');
    const [b, l, tu] = glow.ranges;
    expect(l).toBeNull();
    expect(b?.start).toBe(0);
    expect(tu?.start).toBe(b?.count);
    const position = glow.geometry.getAttribute('position');
    expect(position.count).toBe((b?.count ?? 0) + (tu?.count ?? 0));
    expect(glow.geometry.getIndex()?.array).toBeInstanceOf(Uint16Array);
    // The bulb's sphere sits round its light, the tube runs along x.
    const box = glow.geometry.boundingSphere;
    expect(box).not.toBeNull();
    let tubeMinX = Infinity;
    let tubeMaxX = -Infinity;
    for (let i = tu?.start ?? 0; i < (tu?.start ?? 0) + (tu?.count ?? 0); i++) {
      tubeMinX = Math.min(tubeMinX, position.getX(i));
      tubeMaxX = Math.max(tubeMaxX, position.getX(i));
    }
    expect(tubeMaxX - tubeMinX).toBeCloseTo(T.glow.tubeLengthM, 3);
    if (b) setGlow(glow.geometry, b, 2, 1, 0.5);
    const color = glow.geometry.getAttribute('color');
    expect([color.getX(0), color.getY(0), color.getZ(0)]).toEqual([2, 1, 0.5]);
    expect(color.getX(b?.count ?? 0)).toBe(0);
    glow.geometry.dispose();
    expect(lampGlowGeometry([lantern], 0, T)).toBeNull();
  });

  it("glow: a lamp's light under a door is a strip of its own, flames included (P18.7)", () => {
    const lantern: PrefabLight = {
      ...bulb,
      id: 'l',
      kind: 'lantern',
      leak: {
        door: 'poi:test/door:d',
        position: [1, 0.2, 2],
        yawRad: Math.PI,
        sizeM: [0.7, 0.016],
      },
    };
    const glow = lampGlowGeometry([bulb, lantern], 0, T);
    if (!glow) throw new Error('no glow');
    expect(glow.leaks[0]).toBeNull();
    expect(glow.ranges[1]).toBeNull();
    const strip = glow.leaks[1];
    expect(strip?.count).toBe(4);
    expect(strip?.start).toBe(glow.ranges[0]?.count);
    const position = glow.geometry.getAttribute('position');
    const xs: number[] = [];
    for (let i = strip?.start ?? 0; i < (strip?.start ?? 0) + 4; i++) {
      xs.push(position.getX(i));
      expect(position.getZ(i)).toBeCloseTo(2, 6);
      expect(Math.abs(position.getY(i) - 0.2)).toBeCloseTo(0.008, 6);
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.7, 6);
    glow.geometry.dispose();
  });
});

describe('the builder’s shelters', () => {
  it('has one per roof and awning, footprint with the overhang, ground to the top', () => {
    // Three roofs (house, shop, shed) and three awnings (two chhajjas, the shop's).
    expect(BUILD.shelters).toHaveLength(6);
    const house = BUILD.shelters.find(
      (s) => s.min[0] < 0 && s.max[0] > 7 && s.min[2] < 0 && s.max[2] > 5 && s.max[1] > 6,
    );
    expect(house).toBeDefined();
    if (!house) return;
    // The slate's overhang (0.45 m) past the walls' centrelines, from the ground.
    expect(house.min[0]).toBeLessThan(-0.4);
    expect(house.max[0]).toBeGreaterThan(7.4);
    expect(house.min[1]).toBe(0);
    // Up to the ridge, above the eaves at the top of the two storeys.
    const top = BUILD.rooms.find((r) => r.id.endsWith('room:house-1'))?.max[1] ?? 0;
    expect(house.max[1]).toBeGreaterThan(top + 1);
    // Drips leave from the eaves (P10.5b): the slate's lowest edge, a little below the walls'
    // top (the overhang's drop), on the two sides its ridge runs along (front and back: z).
    expect(house.eaveY).toBeDefined();
    expect(house.eaveY ?? 0).toBeLessThan(top + 0.3);
    expect(house.eaveY ?? 0).toBeGreaterThan(top - 0.6);
    expect(house.eaves).toBe(SHELTER_SIDE.minZ | SHELTER_SIDE.maxZ);
  });

  it('gives each roof and awning its eaves: a lean-to’s low edge, a flat roof’s four sides', () => {
    // The shed's lean-to (eaves at the back, z = its footprint's min) and the shop's RCC slab.
    const shed = BUILD.shelters.find((s) => s.eaves === SHELTER_SIDE.minZ && s.max[1] > 2);
    expect(shed).toBeDefined();
    if (shed) expect(shed.eaveY ?? 0).toBeLessThan(shed.max[1] - 0.3);
    const flat = BUILD.shelters.filter((s) => s.eaves === SHELTER_SIDE.all);
    expect(flat).toHaveLength(1);
    // The parapet stands above the slab: drips leave from the slab, a metre below the top.
    const slab = flat[0];
    if (slab) expect(slab.eaveY ?? 0).toBeLessThan(slab.max[1] - 0.8);
    // Awnings shed off their front only: one side, the one farther from the walls they hang on.
    const single = BUILD.shelters.filter(
      (s) => s.eaves !== undefined && [1, 2, 4, 8].includes(s.eaves) && s !== shed,
    );
    expect(single).toHaveLength(3);
    for (const a of single) {
      // An awning is thin: its eaves within its root's height of its top.
      expect(a.max[1] - (a.eaveY ?? 0)).toBeLessThan(0.2);
    }
  });
});

describe('createPoiInterior', () => {
  const setup = () => {
    const ambient = createAmbientVolumes();
    const shelters = createShelters();
    const lights = createLightManager(null);
    const shutDoors = new Set<string>(BUILD.doors.map((d) => d.id));
    const interior = createPoiInterior('poi:test', BUILD, 0, {
      ambient,
      shelters,
      lights,
      doorShut: (id) => shutDoors.has(id),
      tuning: T,
    });
    return { ambient, shelters, lights, shutDoors, interior };
  };

  it('registers volumes and lamps near, shelters unless hidden, and lets them go', () => {
    const { ambient, shelters, lights, interior } = setup();
    interior.setTier('shell');
    expect(shelters.count).toBe(6);
    expect(ambient.count).toBe(0);
    expect(lights.stats().lamps).toBe(0);
    interior.setTier('near');
    expect(ambient.count).toBe(3);
    expect(lights.stats().lamps).toBe(2);
    expect(interior.stats()).toMatchObject({ volumes: 3, shelters: 6, lights: 2 });
    // The house is a room: the sky's fill fades out and its reverb is named.
    const at = ambient.at(2, 1.5, 2.5, { ambient: 1, environment: 1 });
    expect(at.ambient).toBeCloseTo(T.ambient, 6);
    expect(ambient.innermost(2, 1.5, 2.5)?.reverb).toBe('room');
    interior.setTier('near');
    expect(ambient.count).toBe(3);
    interior.setTier('hidden');
    expect(shelters.count).toBe(0);
    expect(ambient.count).toBe(0);
    expect(lights.stats().lamps).toBe(0);
    interior.dispose();
  });

  it('lights its lamps (the shop’s tube is off) and glows by their levels', () => {
    const { lights, interior } = setup();
    interior.setTier('near');
    lights.update(2, 2, 2.5, 1, 1 / 60);
    interior.updateLamps();
    expect(interior.stats().lit).toBe(1);
    const glow = interior.glow;
    if (!glow) throw new Error('no glow');
    const color = glow.getAttribute('color');
    // The bulb (first light) glows its colour × the tuning's intensity; the tube is dark.
    expect(color.getX(0)).toBeCloseTo(T.glow.intensity, 3);
    expect(color.getX(color.count - 1)).toBe(0);
    // No lantern among its lights: the flames keep their default.
    expect(interior.flame).toEqual({ interior: -1, exterior: -1 });
    // Switched: both on, then back to the prefab's (the tube off).
    interior.switchLamps(true);
    lights.update(2, 2, 2.5, 2, 1 / 60);
    expect(interior.stats().lit).toBe(2);
    interior.switchLamps(null);
    lights.update(2, 2, 2.5, 3, 1 / 60);
    expect(interior.stats().lit).toBe(1);
    // One lamp by its entity id (P17: the story's lamps), then back to the prefab's.
    const tubeId = BUILD.lights.find((l) => l.kind === 'tube')?.id ?? '';
    expect(tubeId).toMatch(/\/light:/);
    interior.setLamp(tubeId, true);
    lights.update(2, 2, 2.5, 4, 1 / 60);
    expect(interior.stats().lit).toBe(2);
    interior.setLamp(tubeId, null);
    lights.update(2, 2, 2.5, 5, 1 / 60);
    expect(interior.stats().lit).toBe(1);
    interior.dispose();
  });

  it('lets a lamp haze the fog only while the camera is in its room', () => {
    const { lights, interior } = setup();
    interior.setTier('near');
    const slotHaze = (): boolean | undefined => {
      lights.update(2, 2, 2.5, 1, 1 / 60);
      const lit = lights.group.children.filter(
        (o) => (o as unknown as { intensity: number }).intensity > 0,
      );
      expect(lit).toHaveLength(1);
      return lit[0]?.userData.haze as boolean | undefined;
    };
    lights.setPool({
      slots: 2,
      shadowSlots: 0,
      maxDistanceM: 70,
      fadeM: 10,
      slotFadeS: 0,
      shadowMapSize: 64,
    });
    // Outside, before the front: the house's bulb lights the particles, not the haze.
    const front = view([3.5, 1.6, 15], [3.5, 1.5, 5]);
    interior.view(front.eye, front.frustum);
    expect(slotHaze()).toBe(false);
    // In the house's ground floor, the bulb's room: it does.
    const inside = view([2, 1.6, 2.5], [6, 1.6, 2.5]);
    interior.view(inside.eye, inside.frustum);
    expect(slotHaze()).toBe(true);
    // Upstairs (another of the POI's rooms): not again.
    const upstairs = view([2, 4.6, 2.5], [6, 4.6, 2.5]);
    interior.view(upstairs.eye, upstairs.frustum);
    expect(interior.room).toBe('poi:test/room:house-1');
    expect(slotHaze()).toBe(false);
    interior.dispose();
  });

  it('shows the interior inside, or through a portal it can see from near', () => {
    const { interior, shutDoors } = setup();
    interior.setTier('near');
    // Inside the house.
    const inside = view([2, 1.6, 2.5], [6, 1.6, 2.5]);
    interior.view(inside.eye, inside.frustum);
    expect(interior.inside).toBe(true);
    expect(interior.room).toBe('poi:test/room:house-0');
    expect(interior.viewFade).toBe(1);
    // Before the front, 10 m out: through its windows.
    const front = view([3.5, 1.6, 15], [3.5, 1.5, 5]);
    interior.view(front.eye, front.frustum);
    expect(interior.inside).toBe(false);
    expect(interior.viewFade).toBe(1);
    // Facing away, or 30 m out: hidden.
    const away = view([3.5, 1.6, 15], [3.5, 1.5, 30]);
    interior.view(away.eye, away.frustum);
    expect(interior.viewFade).toBe(0);
    const far = view([3.5, 1.6, 35], [3.5, 1.5, 5]);
    interior.view(far.eye, far.frustum);
    expect(interior.viewFade).toBe(0);
    // Behind the shop's back wall (no windows there), its door shut: hidden; open: shown.
    const back = view([12.5, 1.6, -8], [12.5, 1.5, 0], 20);
    interior.view(back.eye, back.frustum);
    expect(interior.viewFade).toBe(0);
    shutDoors.delete('poi:test/door:shop-back');
    interior.view(back.eye, back.frustum);
    expect(interior.viewFade).toBe(1);
    // Debug pin.
    interior.pin(false);
    interior.view(inside.eye, inside.frustum);
    expect(interior.viewFade).toBe(0);
    interior.pin(null);
    // Not near (shell or hidden): only from inside.
    interior.setTier('shell');
    interior.view(front.eye, front.frustum);
    expect(interior.viewFade).toBe(0);
    interior.dispose();
  });
});
