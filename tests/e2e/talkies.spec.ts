import type { Page } from '@playwright/test';
import { TALKIES_PREFAB } from '../../src/content/pois/talkies.ts';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Rajmahal Talkies and the bus stand (P16.2) at `?spawn=talkies`, at night in the rain: the talkies
// is built and near when play starts, its props loaded and its boards painted; the lobby, the
// auditorium and the projection room are rooms; the projection room is reachable on foot (up the
// outside flight on the lobby's south wall, through its door, standing in it puts the camera in its
// room); every marker and spot the orchestrator scripts Nights 1–2 against exists at both POIs
// (the bus stand builds at the shell tier from here). Spots the game has no verb for yet (the
// projector) aren't registered, so they're checked in the prefab. State only (no pixel reads), so
// it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
/** Load, the click, the walk and the polls below, on software GL. */
const SPEC_TIMEOUT_MS = CI ? 360_000 : 120_000;
const TALKIES = 'poi:talkies';
const BUS = 'poi:bus-stand';

type V3 = [number, number, number];
type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  props: { meshes: number; missing: number } | null;
};
type DecalStats = {
  ready: boolean;
  pois: { poi: string; shell: number; interior: number; meshes: number }[];
};
type PoiInfo = {
  origin: { x: number; y: number; z: number; yawDeg: number };
  markers: Record<string, V3>;
  rooms: readonly { id: string }[];
};
type Hook = {
  buildings: { stats(): PoiStats[]; decals(): DecalStats; poi(id: string): PoiInfo | null };
  doors: { state(id: string): string | null; use(id: string): void };
  interaction: { ids(): string[] };
};

const poiInfo = (page: Page, id: string): Promise<PoiInfo | null> =>
  page.evaluate((p) => (window.__DS__ as unknown as Hook).buildings.poi(p), id);

const room = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: { room: string | null } } | undefined)
        ?.interiors?.room ?? null,
  );

const TALKIES_MARKERS = [
  'entrance',
  'lobby',
  'booking',
  'auditorium',
  'screen',
  'back-row',
  'projection-room',
  'projector',
  'collectible-1',
  'collectible-2',
  'collectible-3',
];
const BUS_MARKERS = ['shelter', 'booth', 'bus-door', 'conductor', 'collectible-1', 'collectible-2'];
const TALKIES_DOORS = ['entrance', 'booking', 'auditorium', 'exit', 'projection'];

test('the talkies and the bus stand: built, rooms, the projection room reached on foot, markers and spots', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=talkies&time=22:00&weather=rain');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Built and near when play starts; the bus stand built too (the shell tier from here).
  const stats = await page.evaluate(() =>
    (window.__DS__ as unknown as Hook).buildings
      .stats()
      .filter((s) => s.poi === 'poi:talkies' || s.poi === 'poi:bus-stand'),
  );
  const talkies = stats.find((s) => s.poi === TALKIES);
  expect(talkies?.built).toBe(true);
  expect(talkies?.tier).toBe('near');
  expect(talkies?.distanceM ?? 99).toBeLessThan(25);
  expect(talkies?.props?.missing).toBe(0);
  await expect
    .poll(async () => (await poiInfo(page, BUS)) !== null, { timeout: STATE_MS })
    .toBe(true);

  // Their boards, posters and calendars, painted outside and in.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings.decals());
  expect(decals.ready).toBe(true);
  expect(decals.pois.find((p) => p.poi === TALKIES)).toMatchObject({ shell: 8, interior: 6 });
  expect(decals.pois.find((p) => p.poi === BUS)).toMatchObject({ shell: 9, interior: 2 });

  // Rooms, doors, markers.
  const info = await poiInfo(page, TALKIES);
  const bus = await poiInfo(page, BUS);
  if (!info || !bus) throw new Error('the talkies or the bus stand is not built');
  expect(info.origin.yawDeg).toBe(0);
  expect(info.rooms.map((r) => r.id).sort()).toEqual(
    [`${TALKIES}/room:auditorium-0`, `${TALKIES}/room:lobby-0`, `${TALKIES}/room:lobby-1`].sort(),
  );
  expect(bus.rooms.map((r) => r.id)).toEqual([`${BUS}/room:booth-0`]);
  for (const name of TALKIES_MARKERS) expect(info.markers[name], `talkies ${name}`).toBeDefined();
  for (const name of BUS_MARKERS) expect(bus.markers[name], `bus stand ${name}`).toBeDefined();
  for (const id of TALKIES_DOORS) {
    const state = await page.evaluate(
      (d) => (window.__DS__ as unknown as Hook).doors.state(d),
      `${TALKIES}/door:${id}`,
    );
    expect(state, id).toBe('closed');
  }

  // Spots: the phones are registered (a known verb); the projector waits for its verb.
  const ids = await page.evaluate(() => (window.__DS__ as unknown as Hook).interaction.ids());
  expect(ids).toContain(`${TALKIES}/interactable:phone`);
  expect(ids).toContain(`${BUS}/interactable:phone`);
  expect(TALKIES_PREFAB.interactables.map((i) => [i.id, i.kind])).toEqual(
    expect.arrayContaining([
      ['projector', 'projector'],
      ['phone', 'phone'],
    ]),
  );

  // On foot to the projection room: from the flight's foot (the lobby's south wall, by the
  // facade) walk west up it, stop on its top tread, open the door beside it and step in.
  const o = info.origin;
  const at = (x: number, y: number, z: number): V3 => [o.x + x, o.y + y, o.z + z];
  await page.evaluate(
    (p) => window.__DS__?.teleport(p, { yawDeg: 90, pitchDeg: 0 }),
    at(10, 0.05, -17.62),
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const climb = await page.evaluate(
    async ([stopX, ms]) => {
      const ds = window.__DS__;
      let feet = ds?.state().player?.feet ?? [0, 0, 0];
      let top = feet[1];
      ds?.input.hold('moveForward');
      const until = performance.now() + ms;
      while (performance.now() < until && feet[0] > stopX) {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        feet = ds?.state().player?.feet ?? feet;
        top = Math.max(top, feet[1]);
      }
      ds?.input.release('moveForward');
      return { feet, top };
    },
    [o.x + 4.05, STATE_MS] as const,
  );
  // Up the 3.6 m flight (the room's floor is 3.6 m over the pad).
  expect(climb.top - o.y).toBeGreaterThan(3.2);
  await page.evaluate(() => {
    const p = window.__DS__?.state().player?.feet;
    if (p) window.__DS__?.teleport([p[0], p[1] + 0.02, p[2]], { yawDeg: 180, pitchDeg: 0 });
  });
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(
    (d) => (window.__DS__ as unknown as Hook).doors.use(d),
    `${TALKIES}/door:projection`,
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          (d) => (window.__DS__ as unknown as Hook).doors.state(d),
          `${TALKIES}/door:projection`,
        ),
      { timeout: STATE_MS },
    )
    .toBe('open');
  await page.evaluate(async () => {
    const ds = window.__DS__;
    ds?.input.hold('moveForward');
    const until = performance.now() + 1600;
    while (performance.now() < until) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    ds?.input.release('moveForward');
  });
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${TALKIES}/room:lobby-1`);
  const inside = await page.evaluate(() => window.__DS__?.state().player?.feet[1] ?? 0);
  expect(inside - o.y).toBeGreaterThan(3.4);

  // The lobby and the auditorium are rooms of their own (their markers' feet are inside them).
  for (const [name, id] of [
    ['lobby', 'lobby-0'],
    ['auditorium', 'auditorium-0'],
  ] as const) {
    const m = info.markers[name];
    if (!m) throw new Error(`no ${name} marker`);
    await page.evaluate(
      (p) => window.__DS__?.teleport([p[0], p[1] + 0.02, p[2]], { yawDeg: 90, pitchDeg: 0 }),
      m,
    );
    await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
    await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${TALKIES}/room:${id}`);
  }

  expect(consoleErrors).toEqual([]);
});
