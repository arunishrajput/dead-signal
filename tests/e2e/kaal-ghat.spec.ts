import type { Page } from '@playwright/test';
import { IRON_BRIDGE_PREFAB } from '../../src/content/pois/iron-bridge.ts';
import { KAAL_GHAT_PREFAB } from '../../src/content/pois/kaal-ghat.ts';
import {
  expect,
  expectPlayer,
  flowState,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// Kaal Ghat and the iron bridge (P17.2). At `?spawn=kaal-ghat`, at night in the rain: it's built and
// near when play starts, its props loaded and its board painted; the keeper's hut is a room
// (standing at `hut` puts the player in it, the terrace in none); every marker, spot, hide spot,
// light, door and item the orchestrator scripts against exists; the pack's spawns are 15–30 m from
// the terrace's middle; the mashaal lying in the wood shed is a pickup. At `?spawn=iron-bridge`: the
// bridge is built and near, and a player put on `west-end` and walking (held input) reaches
// `east-end` without ever dropping below the deck. State only (no pixel reads), so it runs on CI's
// software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders, rooms and the walk on software GL take a while (< 1 FPS drawing). */
const STATE_MS = CI ? 90_000 : 20_000;
/** A cold world load at a far spawn can outlast the fixtures' 60 s locally (as `pishach.spec.ts`). */
const LOAD_MS = CI ? 240_000 : 180_000;
const SPEC_TIMEOUT_MS = LOAD_MS + (CI ? 300_000 : 90_000);
const GHAT = 'poi:kaal-ghat';
const BRIDGE = 'poi:iron-bridge';

const GHAT_MARKERS = [
  'entrance',
  'terrace',
  'ghat-top',
  'ghat-bottom',
  'bargad',
  'vetala-hang',
  'pyre-1',
  'pyre-2',
  'pyre-3',
  'pyre-4',
  'pyre-5',
  'hut',
  'pack-1',
  'pack-2',
  'pack-3',
  'pack-4',
  'collectible-1',
  'collectible-2',
  'collectible-3',
] as const;
const BRIDGE_MARKERS = ['west-end', 'east-end', 'middle', 'under', 'collectible-1'] as const;

type V3 = [number, number, number];
type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  triangles: number;
  colliders: { active: number; parked: number };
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
  interaction?: { ids(): string[]; use(id: string): boolean };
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

/** Stands the player at world feet `at`, facing `yawDeg`, and waits for the ground under them. */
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

async function builtPoi(page: Page, id: string): Promise<{ stats: PoiStats; built: Built }> {
  const stats = await page.evaluate(
    (poi) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === poi),
    id,
  );
  const built = await page.evaluate(
    (poi) => (window.__DS__ as unknown as Hook).buildings?.poi(poi),
    id,
  );
  if (!stats || !built) throw new Error(`${id} is not built`);
  return { stats, built };
}

test('Kaal Ghat: built at ?spawn=kaal-ghat; the hut, its markers, spots, hide spots and the mashaal', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold at a far spawn; CI simulates in software');
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=kaal-ghat&time=22:00&weather=rain&nocreatures');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Built and near when play starts (the level waits for POIs within view of the spawn).
  const { stats, built } = await builtPoi(page, GHAT);
  expect(stats.built).toBe(true);
  expect(stats.tier).toBe('near');
  expect(stats.distanceM).toBeLessThan(25);
  expect(stats.props?.missing).toBe(0);
  expect(stats.colliders.active).toBeGreaterThan(40);
  expect(built.origin.yawDeg).toBe(0);

  // Its board painted: the cremation ground's over the hut's door.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.pois.find((p) => p.poi === GHAT)).toMatchObject({ shell: 1, interior: 0 });

  // Every contract marker; the hanging point 5.5 m up under the bargad's limb.
  for (const name of GHAT_MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
  const hang = built.markers['vetala-hang'] ?? [0, 0, 0];
  expect(hang[1] - built.origin.y).toBeCloseTo(5.5, 2);

  // The pack's spawns: 15–30 m from the terrace's middle.
  const terrace = built.markers.terrace ?? [0, 0, 0];
  for (const name of ['pack-1', 'pack-2', 'pack-3', 'pack-4'] as const) {
    const p = built.markers[name] ?? [0, 0, 0];
    const d = Math.hypot(p[0] - terrace[0], p[2] - terrace[2]);
    expect(d, `${name} from the terrace`).toBeGreaterThanOrEqual(15);
    expect(d, `${name} from the terrace`).toBeLessThanOrEqual(30);
  }

  // The spots by kind (the pyre where the mashaal is lit, the entrance's bell), both registered.
  const spots = Object.fromEntries(KAAL_GHAT_PREFAB.interactables.map((i) => [i.id, i.kind]));
  expect(spots).toEqual({ pyre: 'pyre', bell: 'bell' });
  const ids = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  expect(ids).toContain(`${GHAT}/interactable:pyre`);
  expect(ids).toContain(`${GHAT}/interactable:bell`);

  // The lights: the embers (lit, outdoors) and the keeper's lantern (cold).
  const lights = Object.fromEntries(KAAL_GHAT_PREFAB.lights.map((l) => [l.id, [l.kind, l.on]]));
  expect(lights).toEqual({ embers: ['oil-lamp', true], 'hut-lamp': ['lantern', false] });

  // The hide spots: the shed's woodpile, under the keeper's cot.
  const hides = await page.evaluate(
    (poi) =>
      (window.__DS__ as unknown as Hook).hiding
        ?.list()
        .filter((h) => h.id.startsWith(`${poi}/`))
        .map((h) => [h.id, h.kind]) ?? [],
    GHAT,
  );
  expect(new Map(hides as [string, string][])).toEqual(
    new Map([
      [`${GHAT}/hide:woodpile`, 'woodpile'],
      [`${GHAT}/hide:under-charpai`, 'under-charpai'],
    ]),
  );

  // The hut's door, shut and not locked.
  const doors = await page.evaluate(
    (poi) =>
      (window.__DS__ as unknown as Hook).doors?.links().filter((d) => d.id.startsWith(`${poi}/`)) ??
      [],
    GHAT,
  );
  expect(doors.map((d) => [d.id, d.open, d.locked])).toEqual([[`${GHAT}/door:hut`, false, false]]);

  // The hut is a room: standing at `hut` puts the player in it; the terrace is in none.
  expect(built.rooms.map((r) => r.id)).toEqual([`${GHAT}/room:hut-0`]);
  await standAt(page, built.markers.hut ?? [0, 0, 0], -90);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${GHAT}/room:hut-0`);
  await standAt(page, terrace, 90);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(null);

  // The mashaal lying in the wood shed: picked up, it's in the jhola.
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) => (window.__DS__ as unknown as Hook).interaction?.use(id) ?? false,
          `${GHAT}/item:mashaal`,
        ),
      { timeout: STATE_MS },
    )
    .toBe(true);
  await expect
    .poll(
      async () =>
        (
          await page.evaluate(
            () =>
              (
                window.__DS__?.state() as unknown as
                  | { inventory?: { slots: (string | null)[] } }
                  | undefined
              )?.inventory?.slots ?? [],
          )
        ).some((s) => s?.startsWith('item:mashaal')),
      { timeout: STATE_MS },
    )
    .toBe(true);

  test.info().annotations.push({
    type: 'kaal-ghat',
    description: `${stats.triangles} triangles, ${stats.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});

test('the iron bridge: built at ?spawn=iron-bridge; walked end to end on its deck', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold at a far spawn; CI simulates in software');
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=iron-bridge&time=22:00&nocreatures');
  await start(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  const { stats, built } = await builtPoi(page, BRIDGE);
  expect(stats.built).toBe(true);
  expect(stats.tier).toBe('near');
  expect(stats.props?.missing).toBe(0);
  expect(built.origin.yawDeg).toBe(90);
  for (const name of BRIDGE_MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
  expect(Object.keys(IRON_BRIDGE_PREFAB.markers)).toEqual(
    expect.arrayContaining([...BRIDGE_MARKERS]),
  );

  // On `west-end`, facing `east-end`, walking (held input) until there; the feet never drop below
  // the deck (its top is the markers' y) by more than a step's skin.
  const west = built.markers['west-end'] ?? [0, 0, 0];
  const east = built.markers['east-end'] ?? [0, 0, 0];
  const yaw = (Math.atan2(-(east[0] - west[0]), -(east[2] - west[2])) * 180) / Math.PI;
  await standAt(page, west, yaw);
  const walk = await page.evaluate(
    async ([to, maxMs]) => {
      const ds = window.__DS__;
      if (!ds) return null;
      let minY = Number.POSITIVE_INFINITY;
      let feet = ds.state().player?.feet ?? [0, 0, 0];
      const t0 = performance.now();
      ds.input.hold('moveForward');
      while (performance.now() - t0 < maxMs) {
        await new Promise((r) => setTimeout(r, 50));
        feet = ds.state().player?.feet ?? feet;
        minY = Math.min(minY, feet[1]);
        if (Math.hypot(feet[0] - (to[0] ?? 0), feet[2] - (to[2] ?? 0)) < 1.2) break;
      }
      ds.input.releaseAll();
      return { minY, feet, ms: performance.now() - t0 };
    },
    [east, CI ? 150_000 : 45_000] as const,
  );
  expect(walk).not.toBeNull();
  const deck = west[1];
  expect(walk?.minY ?? -99).toBeGreaterThan(deck - 0.1);
  expect(
    Math.hypot((walk?.feet[0] ?? 0) - east[0], (walk?.feet[2] ?? 0) - east[2]),
    'reached the east end',
  ).toBeLessThan(1.25);

  test.info().annotations.push({
    type: 'iron-bridge',
    description: `walked in ${Math.round(walk?.ms ?? 0)} ms, lowest feet ${(walk?.minY ?? 0).toFixed(3)} (deck ${deck.toFixed(3)})`,
  });
  expect(consoleErrors).toEqual([]);
});
