import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The navmesh (P13.1): tiles stream round the player from the level's colliders in the navmesh
// worker; paths cross tile borders, avoid walls, and go through doorways only by a door's link,
// never a locked one. State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Tiles build in the worker (~60 ms each), but CI's page answers slowly (software GL). */
const STATE_MS = CI ? 90_000 : 20_000;

type V3 = [number, number, number];
type Waypoint = { x: number; y: number; z: number; link: string | null };
type PathResult = { points: Waypoint[]; partial: boolean } | null;
type NavStats = {
  built: number;
  empty: number;
  pending: number;
  failed: number;
  links: { connected: number; total: number };
  version: number;
};
/** `__DS__.nav` (game/ai/nav/LevelNav.tsx); not in the fixtures' hook type. */
type NavHook = {
  stats(): NavStats;
  ready(x: number, z: number): boolean;
  path(from: V3, to: V3): PathResult;
  closest(p: V3, searchM?: number): V3 | null;
  show(on?: boolean): boolean;
  /** Tiles stream only while something wants them (P13.9). */
  want(on: boolean): void;
};
type DoorInfo = { id: string; state: string; center: V3; outward: V3 };
type Hook = {
  nav?: NavHook;
  doors?: { list(): DoorInfo[]; lock(id: string, on: boolean): void };
};

const stats = (page: Page): Promise<NavStats | null> =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).nav?.stats() ?? null);

const path = (page: Page, from: V3, to: V3): Promise<PathResult> =>
  page.evaluate(([a, b]) => (window.__DS__ as unknown as Hook).nav?.path(a, b) ?? null, [
    from,
    to,
  ] as const);

/** Every corner lies on the mesh (within 5 cm across). */
const onMesh = (page: Page, points: readonly Waypoint[]): Promise<boolean> =>
  page.evaluate(
    (ps) =>
      ps.every((p) => {
        const c = (window.__DS__ as unknown as Hook).nav?.closest([p.x, p.y, p.z], 0.05);
        return !!c && Math.hypot(c[0] - p.x, c[2] - p.z) < 0.05;
      }),
    points,
  );

/** True when the segment a–b passes through the axis-aligned rect (in plan). */
function crosses(a: Waypoint, b: Waypoint, r: { x0: number; z0: number; x1: number; z1: number }) {
  for (let i = 0; i <= 50; i++) {
    const t = i / 50;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true;
  }
  return false;
}

test('greybox: a long path crosses tiles, keeps out of the dark room, every corner on the mesh', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  // Tiles stream only while wanted (a creature, the debug view, a test).
  await page.evaluate(() => (window.__DS__ as unknown as Hook).nav?.want(true));
  // The greybox (±45 m) lies on four tiles round the origin; the rest of the ring is empty.
  await expect
    .poll(
      async () => {
        const s = await stats(page);
        return s && s.pending === 0 ? s.built : -1;
      },
      { timeout: STATE_MS },
    )
    .toBe(4);
  expect((await stats(page))?.failed).toBe(0);
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).nav?.ready(0, 6))).toBe(true);

  // Corner to corner: the lane's west end to the far north-east, across both tile borders.
  const long = await path(page, [-40, 0, 25], [40, 0, -40]);
  expect(long?.partial).toBe(false);
  const ends = long?.points ?? [];
  expect(ends.at(0)?.x).toBeCloseTo(-40, 0);
  expect(ends.at(-1)?.z).toBeCloseTo(-40, 0);
  expect(await onMesh(page, ends)).toBe(true);

  // South of the dark room to north of it (walls x 14.1–20.3, z −10.3 to −4.1; its only doorway
  // faces +x): round it, never through it.
  const round = await path(page, [17, 0, -14], [17, 0, 0]);
  expect(round?.partial).toBe(false);
  const corners = round?.points ?? [];
  expect(corners.length).toBeGreaterThan(2);
  expect(await onMesh(page, corners)).toBe(true);
  const room = { x0: 14.1, z0: -10.3, x1: 20.3, z1: -4.1 };
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    if (a && b) expect(crosses(a, b, room)).toBe(false);
  }
  expect(consoleErrors).toEqual([]);
});

test('world: tiles at the dhaba, a path across a chunk border, the back room only through its door', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  // Tiles stream only while wanted (a creature, the debug view, a test).
  await page.evaluate(() => (window.__DS__ as unknown as Hook).nav?.want(true));
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  // The ring round the spawn is built; of the dhaba's two doors only the PCO booth's has a link
  // (the back room's is locked).
  await expect
    .poll(
      async () => {
        const s = await stats(page);
        return s ? `pending ${s.pending}, built ${s.built >= 9}, links ${s.links.connected}` : null;
      },
      { timeout: STATE_MS },
    )
    .toBe('pending 0, built true, links 1');

  // From the spawn (−860, −720; chunk x −896 to −832) east into the next chunk (to −832…).
  const spawn: V3 = [-860, 43.6, -720];
  const east = await page.evaluate(() => {
    const nav = (window.__DS__ as unknown as Hook).nav;
    // The first walkable point due east, 20–40 m past the border.
    for (let x = -812; x <= -792; x += 2) {
      const p = nav?.closest([x, 40, -720], 2);
      if (p) return p;
    }
    return null;
  });
  expect(east).not.toBeNull();
  const across = await path(page, spawn, east ?? spawn);
  expect(across?.partial).toBe(false);
  const xs = (across?.points ?? []).map((p) => p.x);
  expect(Math.min(...xs)).toBeLessThan(-832);
  expect(Math.max(...xs)).toBeGreaterThan(-832);

  // The back room: locked, no way in; unlocked, the way in goes through its door's link.
  const back = await page.evaluate(
    () =>
      (window.__DS__ as unknown as Hook).doors
        ?.list()
        .find((d) => d.id === 'poi:dhaba/door:back-room') ?? null,
  );
  expect(back?.state).toBe('locked');
  if (!back) return;
  const inside: V3 = [
    back.center[0] - back.outward[0] * 1.5,
    back.center[1],
    back.center[2] - back.outward[2] * 1.5,
  ];
  const locked = await path(page, spawn, inside);
  expect(locked?.partial).toBe(true);
  expect(locked?.points.some((p) => p.link !== null)).toBe(false);
  await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).doors?.lock(id, false),
    'poi:dhaba/door:back-room',
  );
  await expect
    .poll(async () => (await path(page, spawn, inside))?.partial, { timeout: STATE_MS })
    .toBe(false);
  expect((await stats(page))?.links.connected).toBe(2);
  const through = await path(page, spawn, inside);
  expect(through?.points.some((p) => p.link === 'poi:dhaba/door:back-room')).toBe(true);
  expect(
    await onMesh(
      page,
      (through?.points ?? []).filter((p) => p.link === null),
    ),
  ).toBe(true);
  expect(consoleErrors).toEqual([]);
});
