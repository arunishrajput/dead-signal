import type { Page } from '@playwright/test';
import { PHC_HOSTEL_PREFAB } from '../../src/content/pois/phc-hostel.ts';
import {
  expect,
  expectPlayer,
  flowState,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The PHC and the school hostel (P16.5) at `?spawn=phc-hostel`, at night in the rain: it's built and
// near when play starts, its props loaded and its boards painted; the ward, the doctor's room, the
// records room, the dispensary, the morgue, the classroom, the dormitory and the bell tower's foot
// are rooms, and standing at each one's marker (a teleport: the dormitory's is on the first floor,
// up the outside stair) puts the player in it; every marker, spot and hide spot the orchestrator
// scripts against exists; the doors are shut, none locked; the pack's markers are 6–15 m from the
// morgue's door. State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
/**
 * A cold world load at a far spawn can outlast the fixtures' 60 s locally while other sessions
 * share the GPU (as `pishach.spec.ts` found); this spec waits longer before Click to begin.
 */
const LOAD_MS = CI ? 240_000 : 180_000;
/** The load, the click, the first frames and the teleports below, on software GL. */
const SPEC_TIMEOUT_MS = LOAD_MS + (CI ? 300_000 : 90_000);
const POI = 'poi:phc-hostel';
const ROOM = (id: string) => `${POI}/room:${id}`;

const MARKERS = [
  'entrance',
  'ward',
  'doctor',
  'records',
  'vikram-file',
  'yard',
  'morgue-door',
  'morgue',
  'pack-1',
  'pack-2',
  'pack-3',
  'classroom',
  'dormitory',
  'bell-tower',
  'collectible-1',
  'collectible-2',
  'collectible-3',
  'collectible-4',
] as const;

/** Where each room is entered: its marker (the dispensary has none: a point inside it). */
const ROOMS: readonly { room: string; at: string | readonly [number, number, number] }[] = [
  { room: 'ward-0', at: 'ward' },
  { room: 'doctor-0', at: 'doctor' },
  { room: 'records-0', at: 'vikram-file' },
  { room: 'dispensary-0', at: [-7.3, 0.02, 9.0] },
  { room: 'morgue-0', at: 'morgue' },
  { room: 'hostel-0', at: 'classroom' },
  { room: 'hostel-1', at: 'dormitory' },
  { room: 'tower-0', at: 'bell-tower' },
];

type V3 = [number, number, number];
type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  triangles: number;
  props: { meshes: number; missing: number } | null;
};
type DecalStats = {
  ready: boolean;
  pois: { poi: string; shell: number; interior: number; meshes: number }[];
};
type Built = {
  origin: { x: number; y: number; z: number; yawDeg: number };
  rooms: { id: string; min: V3; max: V3 }[];
  markers: Record<string, V3>;
};
type Hook = {
  buildings?: { stats(): PoiStats[]; decals(): DecalStats; poi(id: string): Built | null };
  doors?: { links(): { id: string; open: boolean; locked: boolean }[] };
  hiding?: { list(): { id: string; kind: string }[] };
  interaction?: { ids(): string[] };
};

const room = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: { room: string | null } } | undefined)
        ?.interiors?.room ?? null,
  );

/** `startGame` with this spec's patience (a cold world load at a far spawn). */
async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}

/** Stands the player at world feet `at` (no ray down: a roof is above), facing `yawDeg`. */
async function standAt(page: Page, at: readonly number[], yawDeg: number): Promise<void> {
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

/** Is a world point inside a room's box (in plan, and between its floor and ceiling)? */
const inBox = (r: { min: V3; max: V3 }, p: readonly number[]): boolean =>
  (p[0] ?? 0) > r.min[0] &&
  (p[0] ?? 0) < r.max[0] &&
  (p[1] ?? 0) >= r.min[1] - 0.05 &&
  (p[1] ?? 0) < r.max[1] &&
  (p[2] ?? 0) > r.min[2] &&
  (p[2] ?? 0) < r.max[2];

test('the PHC and the school hostel: built at ?spawn=phc-hostel; its rooms, markers, spots and hide spots', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold at a far spawn; CI simulates in software');
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(
    page,
    renderer,
    'level=world&spawn=phc-hostel&time=22:00&weather=rain&nocreatures',
  );
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Built and near when play starts (the level waits for POIs within view of the spawn).
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    POI,
  );
  expect(stats?.built).toBe(true);
  expect(stats?.tier).toBe('near');
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  expect(stats?.props?.missing).toBe(0);

  // Its boards painted: six outside (the PHC's, three doors', the poster, the hostel's), four in.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.pois.find((p) => p.poi === POI)).toEqual({
    poi: POI,
    shell: 6,
    interior: 4,
    meshes: 2,
  });

  const built = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id),
    POI,
  );
  if (!built) throw new Error('the PHC & hostel is not built');
  expect(built.origin.yawDeg).toBe(0);
  expect(built.rooms.map((r) => r.id).sort()).toEqual(ROOMS.map((r) => ROOM(r.room)).sort());
  for (const name of MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
  const local = (p: readonly number[]): V3 => [
    built.origin.x + (p[0] ?? 0),
    built.origin.y + (p[1] ?? 0),
    built.origin.z + (p[2] ?? 0),
  ];
  const roomBox = (id: string) => {
    const r = built.rooms.find((b) => b.id === ROOM(id));
    if (!r) throw new Error(`no room ${id}`);
    return r;
  };

  // The spots: the phone on the doctor's desk, the files at the records room's rack, the middle
  // slab in the morgue. Only kinds with a verb register at runtime (the phone today); the others
  // wait for the orchestrator's, so they're checked from the prefab against the built rooms.
  const spots = Object.fromEntries(PHC_HOSTEL_PREFAB.interactables.map((i) => [i.id, i]));
  expect(spots.phone?.kind).toBe('phone');
  expect(spots.files?.kind).toBe('files');
  expect(spots['morgue-slab']?.kind).toBe('slab');
  expect(inBox(roomBox('doctor-0'), local(spots.phone?.position ?? [0, -99, 0]))).toBe(true);
  expect(inBox(roomBox('records-0'), local(spots.files?.position ?? [0, -99, 0]))).toBe(true);
  expect(inBox(roomBox('morgue-0'), local(spots['morgue-slab']?.position ?? [0, -99, 0]))).toBe(
    true,
  );
  const registered = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  expect(registered).toContain(`${POI}/interactable:phone`);

  // The hide spots: under a dormitory charpai, an almirah, the yard's water tank.
  const hides = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).hiding
        ?.list()
        .filter((h) => h.id.startsWith(`${id}/`))
        .map((h) => [h.id, h.kind]) ?? [],
    POI,
  );
  expect(new Map(hides as [string, string][])).toEqual(
    new Map([
      [`${POI}/hide:under-charpai`, 'under-charpai'],
      [`${POI}/hide:almirah`, 'almirah'],
      [`${POI}/hide:water-tank`, 'water-tank'],
    ]),
  );

  // Nine doors, all shut and none locked (the creaks are the prefab's).
  const doors = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).doors?.links().filter((d) => d.id.startsWith(`${id}/`)) ??
      [],
    POI,
  );
  expect(doors.map((d) => d.id.split(':').at(-1)).sort()).toEqual(
    [
      'bell-tower',
      'classroom',
      'dispensary',
      'doctor',
      'dormitory',
      'morgue',
      'records',
      'ward',
      'ward-back',
    ].sort(),
  );
  expect(doors.filter((d) => d.locked || d.open)).toEqual([]);

  // The pack's spawns: behind the morgue, 6–15 m from its door, on the pad's flat ground.
  const door = built.markers['morgue-door'] ?? [0, 0, 0];
  for (const name of ['pack-1', 'pack-2', 'pack-3'] as const) {
    const p = built.markers[name] ?? [0, 0, 0];
    const d = Math.hypot(p[0] - door[0], p[2] - door[2]);
    expect(d, `${name} from the morgue's door`).toBeGreaterThanOrEqual(6);
    expect(d, `${name} from the morgue's door`).toBeLessThanOrEqual(15);
    expect(p[2], `${name} behind the morgue`).toBeGreaterThan(roomBox('morgue-0').max[2]);
  }

  // Every room, entered at its marker: the dormitory's is on the first floor (the outside stair's
  // door), so a teleport there stands the player on its boards, 3.2 m up.
  for (const { room: id, at } of ROOMS) {
    const feet = typeof at === 'string' ? (built.markers[at] ?? [0, -99, 0]) : local(at);
    await standAt(page, feet, 90);
    await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(ROOM(id));
    if (id === 'hostel-1') {
      const y = await page.evaluate(() => window.__DS__?.state().player?.feet[1] ?? 0);
      expect(y - built.origin.y).toBeGreaterThan(3.1);
    }
  }

  // Out in the yard: no room.
  await standAt(page, built.markers.yard ?? [0, 0, 0], 180);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(null);

  test.info().annotations.push({
    type: 'phc-hostel',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});
