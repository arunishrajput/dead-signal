import type { Page } from '@playwright/test';
import { BAOLI_PREFAB } from '../../src/content/pois/baoli.ts';
import { HAVELI_PREFAB } from '../../src/content/pois/haveli.ts';
import {
  expect,
  expectPlayer,
  flowState,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The Rawat Haveli and its baoli (P17.1), at night in the rain. At `?spawn=haveli` the haveli is
// built and near, its props loaded and its boards painted; its ten rooms are rooms and standing at
// each one's marker (a teleport: the upstairs ones are on the first floor) puts the player in it;
// every marker, spot and hide spot Night 3 scripts against exists, the payal is a pickup, the prayer
// room's and Dinesh's doors are locked and the rest shut. At `?spawn=baoli` the stepwell is built
// and near, its markers stand at the contract's heights, its valves and offering are there, and the
// player stands on its floor, each landing and its rim. State only (no pixel reads), so it runs on
// CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
/** A cold world load at a far spawn can outlast the fixtures' 60 s (as `pishach.spec.ts` found). */
const LOAD_MS = CI ? 240_000 : 180_000;
/** The load, the click, the first frames and the teleports below, on software GL. */
const SPEC_TIMEOUT_MS = LOAD_MS + (CI ? 300_000 : 90_000);
const HAVELI = 'poi:haveli';
const BAOLI = 'poi:baoli';
const ROOM = (id: string) => `${HAVELI}/room:${id}`;

const HAVELI_MARKERS = [
  'gate',
  'courtyard',
  'portrait-hall',
  'plaque',
  'zenana',
  'kamini-room',
  'prayer-door',
  'prayer-room',
  'ledger',
  'kitchen',
  'dinesh-door',
  'dinesh-room',
  'dinesh-voice-1',
  'dinesh-voice-2',
  'dinesh-voice-3',
  'terrace',
  'collectible-1',
  'collectible-2',
  'collectible-3',
  'collectible-4',
  'collectible-5',
  'collectible-6',
] as const;

/** Where each room is entered: a marker, or a point inside it (POI-local). */
const ROOMS: readonly { room: string; at: string | readonly [number, number, number] }[] = [
  { room: 'gateway-0', at: [10.5, 0.02, 2.5] },
  { room: 'servants-0', at: [18.0, 0.02, -2.0] },
  { room: 'baithak-0', at: 'portrait-hall' },
  { room: 'baithak-1', at: 'dinesh-voice-1' },
  { room: 'kamini-0', at: 'kamini-room' },
  { room: 'kamini-1', at: 'dinesh-room' },
  { room: 'zenana-0', at: [32.6, 0.02, 13.0] },
  { room: 'zenana-1', at: 'dinesh-voice-3' },
  { room: 'kitchen-0', at: 'kitchen' },
  { room: 'prayer-0', at: 'prayer-room' },
];
const UPSTAIRS = new Set(['baithak-1', 'kamini-1', 'zenana-1']);

/** The baoli's contract heights over its pad (the floor's flags 2 cm up). */
const BAOLI_HEIGHTS: Readonly<Record<string, number>> = {
  top: 6.6,
  'landing-1': 5.2,
  'landing-2': 3.6,
  'landing-3': 2.0,
  bottom: 0.02,
  'flight-1': 5.2,
  'flight-2': 3.6,
  'flight-3': 2.0,
  steps: 0.02,
  kamini: 0.02,
  lullaby: 0.02,
};
const BAOLI_MARKERS = [...Object.keys(BAOLI_HEIGHTS), 'collectible-1', 'collectible-2'];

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

async function poiState(page: Page, id: string) {
  const stats = await page.evaluate(
    (poi) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === poi),
    id,
  );
  const built = await page.evaluate(
    (poi) => (window.__DS__ as unknown as Hook).buildings?.poi(poi),
    id,
  );
  if (!built) throw new Error(`${id} is not built`);
  return { stats, built };
}

test('the Rawat Haveli: built at ?spawn=haveli; its rooms, doors, markers, spots, hide spots and the payal', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold at a far spawn; CI simulates in software');
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=haveli&time=22:00&weather=rain&nocreatures');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Built and near when play starts (the level waits for POIs within view of the spawn).
  const { stats, built } = await poiState(page, HAVELI);
  expect(stats?.built).toBe(true);
  expect(stats?.tier).toBe('near');
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  expect(stats?.props?.missing).toBe(0);
  expect(built.origin.yawDeg).toBe(0);

  // Its boards painted: the gate's name outside; inside the plaque, three newspapers, a calendar.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.pois.find((p) => p.poi === HAVELI)).toEqual({
    poi: HAVELI,
    shell: 1,
    interior: 5,
    meshes: 2,
  });

  expect(built.rooms.map((r) => r.id).sort()).toEqual(ROOMS.map((r) => ROOM(r.room)).sort());
  for (const name of HAVELI_MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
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

  // The spots by kind, where Night 3 looks for them: the lock outside the prayer room's door, the
  // reel-to-reel inside, the kitchen's cassette player, Dinesh's transistor in his room and his
  // recorder on the gallery outside it, the pact ledger on the prayer room's lectern (P17.1); all
  // registered (every kind has its verb).
  const spots = Object.fromEntries(HAVELI_PREFAB.interactables.map((i) => [i.id, i]));
  const kinds = Object.fromEntries(HAVELI_PREFAB.interactables.map((i) => [i.id, i.kind]));
  expect(kinds).toEqual({
    'combination-lock': 'combination-lock',
    'reel-player': 'reel-player',
    'kitchen-tape': 'tape-player',
    'dinesh-tape': 'tape-player',
    radio: 'radio',
    ledger: 'ledger',
  });
  const at = (id: string): V3 => local(spots[id]?.position ?? [0, -99, 0]);
  expect(inBox(roomBox('prayer-0'), at('reel-player'))).toBe(true);
  expect(inBox(roomBox('prayer-0'), at('ledger'))).toBe(true);
  expect(inBox(roomBox('prayer-0'), at('combination-lock'))).toBe(false);
  const door = built.markers['prayer-door'] ?? [0, 0, 0];
  expect(
    Math.hypot(at('combination-lock')[0] - door[0], at('combination-lock')[2] - door[2]),
  ).toBeLessThan(1.2);
  expect(inBox(roomBox('kitchen-0'), at('kitchen-tape'))).toBe(true);
  expect(inBox(roomBox('kamini-1'), at('radio'))).toBe(true);
  expect(built.rooms.some((r) => inBox(r, at('dinesh-tape')))).toBe(false);
  const outside = built.markers['dinesh-door'] ?? [0, 0, 0];
  expect(
    Math.hypot(at('dinesh-tape')[0] - outside[0], at('dinesh-tape')[2] - outside[2]),
  ).toBeLessThan(1.5);
  const registered = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  for (const id of Object.keys(kinds)) expect(registered).toContain(`${HAVELI}/interactable:${id}`);
  // The payal: a pickup on the lectern in the prayer room.
  expect(registered).toContain(`${HAVELI}/item:payal`);
  const payal = HAVELI_PREFAB.items.find((i) => i.id === 'payal');
  expect(payal?.item).toBe('item:payal');
  expect(inBox(roomBox('prayer-0'), local(payal?.position ?? [0, -99, 0]))).toBe(true);

  // The two lamps lit, every other fitting registered off.
  const lit = HAVELI_PREFAB.lights.filter((l) => l.on).map((l) => [l.id, l.kind]);
  expect(lit).toEqual([
    ['prayer-lamp', 'oil-lamp'],
    ['dinesh-lamp', 'lantern'],
  ]);

  // The hide spots: the zenana's almirah, under a servants' charpai, the kitchen yard's woodpile.
  const hides = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).hiding
        ?.list()
        .filter((h) => h.id.startsWith(`${id}/`))
        .map((h) => [h.id, h.kind]) ?? [],
    HAVELI,
  );
  expect(new Map(hides as [string, string][])).toEqual(
    new Map([
      [`${HAVELI}/hide:almirah`, 'almirah'],
      [`${HAVELI}/hide:under-charpai`, 'under-charpai'],
      [`${HAVELI}/hide:woodpile`, 'woodpile'],
    ]),
  );

  // The doors: the prayer room's and Dinesh's locked, the rest shut (and creaking: the prefab's).
  const doors = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).doors?.links().filter((d) => d.id.startsWith(`${id}/`)) ??
      [],
    HAVELI,
  );
  const byId = Object.fromEntries(doors.map((d) => [d.id.split(':').at(-1), d]));
  expect(Object.keys(byId).sort()).toEqual(
    [
      'baithak',
      'dinesh',
      'gate',
      'kamini',
      'kitchen',
      'prayer',
      'servants',
      'upper-far',
      'upper-room',
      'zenana',
    ].sort(),
  );
  expect(doors.filter((d) => d.open)).toEqual([]);
  expect(
    doors
      .filter((d) => d.locked)
      .map((d) => d.id.split(':').at(-1))
      .sort(),
  ).toEqual(['dinesh', 'prayer']);

  // Every room, entered at its marker: the upstairs ones stand the player on the first floor.
  for (const { room: id, at: where } of ROOMS) {
    const feet = typeof where === 'string' ? (built.markers[where] ?? [0, -99, 0]) : local(where);
    await standAt(page, feet, 90);
    await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(ROOM(id));
    if (UPSTAIRS.has(id)) {
      const y = await page.evaluate(() => window.__DS__?.state().player?.feet[1] ?? 0);
      expect(y - built.origin.y, id).toBeGreaterThan(3.3);
    }
  }

  // Out in the outer court: no room.
  await standAt(page, built.markers.courtyard ?? [0, 0, 0], 180);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(null);

  test.info().annotations.push({
    type: 'haveli',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});

test('the baoli: built at ?spawn=baoli; its markers at the contract heights, its valves and offering, its floors stood on', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold at a far spawn; CI simulates in software');
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=baoli&time=22:00&weather=rain&nocreatures');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  const { stats, built } = await poiState(page, BAOLI);
  expect(stats?.built).toBe(true);
  expect(stats?.tier).toBe('near');
  expect(stats?.distanceM ?? 99).toBeLessThan(20);
  expect(stats?.props?.missing).toBe(0);
  expect(built.rooms).toEqual([]);
  // The numbers scratched on the back wall.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.pois.find((p) => p.poi === BAOLI)?.shell).toBe(1);
  expect(BAOLI_PREFAB.decals[0]?.lines.map((l) => l.text)).toContain('११७०');

  // Every marker, at its height over the pad.
  for (const name of BAOLI_MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
  for (const [name, h] of Object.entries(BAOLI_HEIGHTS)) {
    const y = (built.markers[name]?.[1] ?? -99) - built.origin.y;
    expect(Math.abs(y - h), `${name} at ${h} m`).toBeLessThan(0.011);
  }

  // The valves on their landings and the offering at the foot of the last flight, all registered.
  const kinds = Object.fromEntries(BAOLI_PREFAB.interactables.map((i) => [i.id, i.kind]));
  expect(kinds).toEqual({
    'valve-1': 'valve',
    'valve-2': 'valve',
    'valve-3': 'valve',
    offering: 'offering',
  });
  const registered = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  for (const id of Object.keys(kinds)) expect(registered).toContain(`${BAOLI}/interactable:${id}`);
  const valveY = (n: number) =>
    BAOLI_PREFAB.interactables.find((i) => i.id === `valve-${n}`)?.position[1] ?? -99;
  expect(valveY(1)).toBeGreaterThan(5.2);
  expect(valveY(2)).toBeGreaterThan(3.6);
  expect(valveY(2)).toBeLessThan(5.2);
  expect(valveY(3)).toBeGreaterThan(2.0);
  expect(valveY(3)).toBeLessThan(3.6);
  // The tank's inner footprint (the water's) is ±5 m: every landing and flight marker inside it.
  for (const name of ['landing-1', 'landing-2', 'landing-3', 'flight-1', 'flight-2', 'flight-3']) {
    const p = built.markers[name] ?? [99, 0, 99];
    expect(Math.abs(p[0] - built.origin.x), name).toBeLessThan(5);
    expect(Math.abs(p[2] - built.origin.z), name).toBeLessThan(5);
  }

  // Stood on: the floor, each landing and the rim (their stone is solid under the feet).
  for (const name of ['bottom', 'landing-3', 'landing-2', 'landing-1', 'top'] as const) {
    await standAt(page, built.markers[name] ?? [0, 0, 0], 0);
    const y = await page.evaluate(() => window.__DS__?.state().player?.feet[1] ?? 0);
    expect(Math.abs(y - (built.markers[name]?.[1] ?? 0)), name).toBeLessThan(0.12);
  }

  test.info().annotations.push({
    type: 'baoli',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});
