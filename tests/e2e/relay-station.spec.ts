import type { Page } from '@playwright/test';
import { RELAY_STATION_PREFAB } from '../../src/content/pois/relay-station.ts';
import { STAFF_QUARTERS_PREFAB } from '../../src/content/pois/staff-quarters.ts';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The relay station and its staff quarters (P17.4), Night 5's places, at `?spawn=relay-station` and
// `?spawn=staff-quarters` at night in a storm: each is built and near when play starts, its props
// loaded; its rooms are rooms (a teleport to each room's marker puts the player in it); every
// contract marker, spot, light (all off: the power is dead), item and hide spot exists with its
// exact id; the station's `wicket` is locked and opens once `item:key-relay-gate` is in the pouch;
// the mast's foot is clear but for its railing (from the prefab). State only (no pixel reads), so
// it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const SPEC_TIMEOUT_MS = 300_000;
const RELAY = 'poi:relay-station';
const QUARTERS = 'poi:staff-quarters';
const F = 0.02;

type V3 = [number, number, number];
type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  props: { meshes: number; missing: number } | null;
};
type DoorInfo = {
  id: string;
  state: string;
  center: V3;
  outward: V3;
};
type Hook = {
  buildings?: {
    stats(): PoiStats[];
    poi(id: string): {
      origin: { x: number; y: number; z: number; yawDeg: number };
      rooms: { id: string }[];
      markers: Record<string, V3>;
    } | null;
    castDown(x: number, z: number, fromY?: number): { y: number } | null;
  };
  doors?: { list(): DoorInfo[]; state(id: string): string | null };
  interaction?: { focus(): string | null; ids(): string[]; info(id: string): unknown | null };
  interiors?: { stats(): { poi: string; rooms: number; lights: number; lit: number }[] };
  inventory?: { add(id: string, n?: number): number; get(): { pouch: string[] } };
};
type InteriorsState = { room: string | null };

const RELAY_ROOMS = [
  'transmitter-hall-0',
  'generator-room-0',
  'corridor-0',
  'studio-0',
  'control-room-0',
  'office-0',
  'library-0',
];
const QUARTERS_ROOMS = [
  'negi-home-0',
  'negi-inner-0',
  'negi-kitchen-0',
  'pande-home-0',
  'rana-home-0',
  'shed-0',
];

/** The brief's contract, per POI. */
const CONTRACT = {
  [RELAY]: {
    markers: [
      'gate',
      'wicket',
      'yard',
      'station-door',
      'transmitter-hall',
      'transmitter',
      'generator-room',
      'generator',
      'fuel-tank',
      'control-room',
      'glass',
      'studio',
      'mic',
      'sharda',
      'office',
      'ladder-foot',
      'collectible-1',
      'collectible-2',
      'collectible-3',
      'collectible-4',
      'collectible-5',
      'collectible-6',
    ],
    spots: [
      ['transmitter', 'transmitter'],
      ['engineer-tape', 'tape-player'],
      ['generator', 'generator'],
      ['fuel-tank', 'fuel-tank'],
      ['mic', 'mic'],
    ],
    lights: [
      'hall-1',
      'hall-2',
      'generator-1',
      'control-1',
      'studio-1',
      'on-air',
      'office-1',
      'corridor-1',
      'yard-1',
    ],
    items: [['crank', 'item:crank-handle']],
    hides: [
      ['almirah', 'almirah'],
      ['water-tank', 'water-tank'],
    ],
    doors: ['wicket', 'station'],
    // Each room and the marker (or a point, POI frame) that stands in it.
    standIn: [
      ['transmitter-hall-0', 'transmitter-hall'],
      ['transmitter-hall-0', 'transmitter'],
      ['generator-room-0', 'generator-room'],
      ['generator-room-0', 'generator'],
      ['generator-room-0', 'fuel-tank'],
      ['corridor-0', [17.5, F, 6.77]],
      ['control-room-0', 'control-room'],
      ['control-room-0', 'glass'],
      ['studio-0', 'studio'],
      ['studio-0', 'mic'],
      ['office-0', 'office'],
      ['library-0', [23.2, F, 4.2]],
    ],
  },
  [QUARTERS]: {
    markers: [
      'entrance',
      'negi-door',
      'negi-home',
      'height-marks',
      'negi-kitchen',
      'pande-home',
      'shed',
      'collectible-1',
      'collectible-2',
      'collectible-3',
      'collectible-4',
    ],
    spots: [
      ['height-marks', 'height-marks'],
      ['birthday-tape', 'tape-player'],
      ['radio', 'radio'],
    ],
    lights: [] as string[],
    items: [
      ['gate-key', 'item:key-relay-gate'],
      ['diesel', 'item:diesel'],
    ],
    hides: [
      ['almirah-home', 'almirah'],
      ['under-charpai-home', 'under-charpai'],
      ['woodpile', 'woodpile'],
    ],
    doors: ['negi', 'pande', 'shed'],
    standIn: [
      ['negi-home-0', 'negi-home'],
      ['negi-home-0', 'height-marks'],
      ['negi-inner-0', 'negi-inner'],
      ['negi-kitchen-0', 'negi-kitchen'],
      ['pande-home-0', 'pande-home'],
      ['rana-home-0', [1.9, F, 11.5]],
      ['shed-0', 'shed'],
    ],
  },
} as const;

const PREFABS = { [RELAY]: RELAY_STATION_PREFAB, [QUARTERS]: STAFF_QUARTERS_PREFAB } as const;

const room = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: InteriorsState } | undefined)?.interiors
        ?.room ?? null,
  );

/** `startGame` with this spec's patience (as the mandir's: CI's click and first frames are slow). */
async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}

/** Stands the player at a point's feet (no ray down: a roof is above), with a view. */
async function standAt(page: Page, at: readonly number[], yawDeg = 0) {
  await page.evaluate(
    ([p, yaw]) =>
      window.__DS__?.teleport([p[0] ?? 0, (p[1] ?? 0) + 0.02, p[2] ?? 0], {
        yawDeg: yaw,
        pitchDeg: 0,
      }),
    [at, yawDeg] as const,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
}

/** Built and near, its rooms by id, every contract id, each room stood in. */
async function checkPoi(page: Page, poi: typeof RELAY | typeof QUARTERS): Promise<void> {
  const contract = CONTRACT[poi];
  const prefab = PREFABS[poi];
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    poi,
  );
  expect(stats?.built, `${poi} built`).toBe(true);
  expect(stats?.tier, `${poi} near`).toBe('near');
  expect(stats?.props?.missing, `${poi} props loaded`).toBe(0);
  const built = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id),
    poi,
  );
  if (!built) throw new Error(`${poi} is not built`);
  expect(built.origin.yawDeg).toBe(0);
  const rooms = poi === RELAY ? RELAY_ROOMS : QUARTERS_ROOMS;
  expect(built.rooms.map((r) => r.id).sort()).toEqual(rooms.map((r) => `${poi}/room:${r}`).sort());
  for (const name of contract.markers) {
    expect(built.markers[name], `${poi} marker ${name}`).toBeDefined();
  }

  // Spots, items, hide spots and doors: registered with the interaction system by their EntityIds.
  const ids = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  for (const [id, kind] of contract.spots) {
    expect(prefab.interactables.find((s) => s.id === id)?.kind, `${poi} spot ${id}`).toBe(kind);
    expect(ids, `${poi} spot ${id} live`).toContain(`${poi}/interactable:${id}`);
  }
  for (const [id, item] of contract.items) {
    expect(prefab.items.find((s) => s.id === id)?.item, `${poi} item ${id}`).toBe(item);
    expect(ids, `${poi} item ${id} live`).toContain(`${poi}/item:${id}`);
  }
  for (const [id, kind] of contract.hides) {
    expect(prefab.hideSpots.find((s) => s.id === id)?.kind, `${poi} hide ${id}`).toBe(kind);
    expect(ids, `${poi} hide ${id} live`).toContain(`${poi}/hide:${id}`);
  }
  for (const id of contract.doors) expect(ids, `${poi} door ${id}`).toContain(`${poi}/door:${id}`);

  // Lights: the contract's ids, every one registered and none lit (no power since 1986).
  for (const id of contract.lights) {
    expect(prefab.lights.find((l) => l.id === id)?.on, `${poi} light ${id} off`).toBe(false);
  }
  expect(prefab.lights.every((l) => !l.on)).toBe(true);
  const lamps = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).interiors?.stats().find((s) => s.poi === id),
    poi,
  );
  expect(lamps?.lights).toBe(prefab.lights.length);
  expect(lamps?.lit).toBe(0);

  // Each room is its own: a teleport to its marker (or a point in it) puts the player in it.
  const world = (p: readonly number[]): V3 => [
    built.origin.x + (p[0] ?? 0),
    built.origin.y + (p[1] ?? 0),
    built.origin.z + (p[2] ?? 0),
  ];
  for (const [id, where] of contract.standIn) {
    const at = typeof where === 'string' ? built.markers[where] : world(where);
    if (!at) throw new Error(`${poi}: no marker ${String(where)}`);
    await standAt(page, at);
    await expect
      .poll(() => room(page), { timeout: STATE_MS, message: `${poi} ${String(where)}` })
      .toBe(`${poi}/room:${id}`);
  }
}

test('the relay station: built at ?spawn=relay-station; its rooms, its contract, the wicket and its key', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow();
  if (CI) test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=relay-station&time=22:00&weather=storm');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    RELAY,
  );
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  await checkPoi(page, RELAY);

  // The mast's foot (the POI + (0, 14), a 7 m base): nothing within x −7…7, z 7…21 but its
  // railing (and the feeder's trench slab, flat under it).
  const inFoot = (x: number, z: number) => x > -7 && x < 7 && z > 7 && z < 21;
  for (const p of RELAY_STATION_PREFAB.props) {
    if (p.id === 'mast-fence') continue;
    expect(inFoot(p.position[0], p.position[2]), `prop ${p.id ?? p.asset}`).toBe(false);
  }
  for (const b of RELAY_STATION_PREFAB.buildings) {
    const [x, , z] = b.position;
    const [w, d] = b.footprint;
    const overlaps = b.yawDeg === 0 && x < 7 && x + w > -7 && z < 21 && z + d > 7;
    expect(overlaps, `building ${b.id}`).toBe(false);
  }

  // The wicket: locked; tried without the key it stays shut; with the key in the pouch it opens.
  const WICKET = `${RELAY}/door:wicket`;
  const doorState = () =>
    page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.state(id), WICKET);
  expect(await doorState()).toBe('locked');
  const faceWicket = () =>
    page.evaluate((id) => {
      const ds = window.__DS__ as unknown as Hook & NonNullable<typeof window.__DS__>;
      const d = ds.doors?.list().find((x) => x.id === id);
      if (!d) throw new Error(`no door ${id}`);
      const x = d.center[0] + d.outward[0] * 1.4;
      const z = d.center[2] + d.outward[2] * 1.4;
      const floor = ds.buildings?.castDown(x, z, d.center[1] + 1.5)?.y ?? d.center[1];
      const yawDeg = (Math.atan2(d.outward[0], d.outward[2]) * 180) / Math.PI;
      ds.teleport([x, floor + 0.02, z], { yawDeg, pitchDeg: 0 });
    }, WICKET);
  await faceWicket();
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await expect
    .poll(() => page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus()), {
      timeout: STATE_MS,
    })
    .toBe(WICKET);
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await page.waitForTimeout(500);
  expect(await doorState()).toBe('locked');
  await page.evaluate(() =>
    (window.__DS__ as unknown as Hook).inventory?.add('item:key-relay-gate'),
  );
  await faceWicket();
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect.poll(doorState, { timeout: STATE_MS }).toBe('open');
  expect(consoleErrors).toEqual([]);
});

test('the staff quarters: built at ?spawn=staff-quarters; their rooms and their contract', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow();
  if (CI) test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=staff-quarters&time=22:00&weather=storm');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    QUARTERS,
  );
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  await checkPoi(page, QUARTERS);
  // The shut quarter is locked (no key opens it).
  expect(
    await page.evaluate(
      (id) => (window.__DS__ as unknown as Hook).doors?.state(id),
      `${QUARTERS}/door:shut`,
    ),
  ).toBe('locked');
  expect(consoleErrors).toEqual([]);
});
