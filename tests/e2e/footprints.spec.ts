import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 120_000 : 30_000, intervals: [250, 500, 1_000] };

/** `__DS__.footprints` (game/ai/footprints/Footprints.tsx, P13.8). */
type FootprintStats = {
  live: number;
  cap: number;
  emitted: number;
  refused: { surface: number; dry: number; ground: number };
  drawn: number;
  nowS: number;
  lifeS: number;
};
type Print = {
  pos: [number, number, number];
  normal: [number, number, number];
  yawDeg: number;
  foot: 'left' | 'right';
  strength: number;
  fade: number;
};
type Hook = {
  footprints: {
    trail(from: [number, number], to: [number, number], y?: number): number;
    clear(): void;
    stats(): FootprintStats;
    age(seconds: number): FootprintStats;
    list(n?: number): Print[];
  };
};

const stats = (page: Page): Promise<FootprintStats> =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).footprints.stats());

const trail = (page: Page, from: [number, number], to: [number, number]): Promise<number> =>
  page.evaluate(([a, b]) => (window.__DS__ as unknown as Hook).footprints.trail(a, b), [
    from,
    to,
  ] as const);

/** Where the highway passes the player: its centre, its direction and its side (unit vectors). */
async function highwayNearPlayer(page: Page) {
  const at = await page.evaluate(() => {
    const feet = window.__DS__?.state().player?.feet;
    const road = window.__DS__?.terrain.road('road:highway', 2);
    if (!feet || !road) return null;
    let best = 1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 1; i < road.length - 1; i++) {
      const p = road[i] as [number, number];
      const d = Math.hypot(p[0] - feet[0], p[1] - feet[2]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const a = road[best - 1] as [number, number];
    const b = road[best + 1] as [number, number];
    const c = road[best] as [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: [number, number] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    return { centre: c, dir, side: [-dir[1], dir[0]] as [number, number], distanceM: bestD };
  });
  if (!at) throw new Error('no highway near the player');
  return at;
}

const off = (p: [number, number], d: [number, number], m: number): [number, number] => [
  p[0] + d[0] * m,
  p[1] + d[1] * m,
];

/**
 * BUILD_PLAN P13.8: the Chudail's backward prints, state only (CI-capable). In the rain on the
 * forest by the highway (`sthaan-highway`): a debug walk lays prints on the wet forest floor and
 * none on the asphalt or its broken edge; no more than the tier's cap live at once; they fade to
 * none after their life; and dry ground takes none.
 */
test('prints lie on wet forest floor, never on the highway or dry ground, capped, and fade', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold; CI simulates in software');
  await openGame(page, renderer, 'level=world&spawn=sthaan-highway&time=22:30&weather=rain');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  const road = await highwayNearPlayer(page);
  expect(road.distanceM).toBeLessThan(40);

  // Along the carriageway: asphalt, no prints.
  const before = await stats(page);
  expect(before.live).toBe(0);
  expect(await trail(page, off(road.centre, road.dir, -5), off(road.centre, road.dir, 5))).toBe(0);
  expect((await stats(page)).refused.surface).toBeGreaterThan(before.refused.surface);

  // From the road out into the forest, either side: prints only clear of the road's ribbon
  // (half its 7 m width plus the 0.6 m broken edge).
  let laid = 0;
  let side = 1;
  for (const s of [1, -1]) {
    laid = await trail(page, road.centre, off(road.centre, road.side, 24 * s));
    if (laid > 0) {
      side = s;
      break;
    }
  }
  expect(laid).toBeGreaterThan(5);
  const prints = await page.evaluate(
    (n) => (window.__DS__ as unknown as Hook).footprints.list(n),
    laid,
  );
  expect(prints).toHaveLength(laid);
  for (const p of prints) {
    const dx = p.pos[0] - road.centre[0];
    const dz = p.pos[2] - road.centre[1];
    // Distance from the centreline (locally straight).
    expect(Math.abs(dx * road.dir[1] - dz * road.dir[0])).toBeGreaterThan(4.1);
    expect(p.strength).toBeGreaterThan(0);
    // Toes back toward the road: she walked away from it.
    const toeX = -Math.sin((p.yawDeg * Math.PI) / 180);
    const toeZ = -Math.cos((p.yawDeg * Math.PI) / 180);
    expect((toeX * road.side[0] + toeZ * road.side[1]) * side).toBeLessThan(-0.99);
  }
  // Feet alternate (a refused step between two prints leaves them a stride apart, same foot).
  for (let i = 1; i < prints.length; i++) {
    const a = prints[i - 1] as Print;
    const b = prints[i] as Print;
    if (Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) < 1) expect(b.foot).not.toBe(a.foot);
  }

  // The cap: walk on until more were laid than may live.
  const cap = (await stats(page)).cap;
  for (let k = 0; k < 40 && (await stats(page)).emitted <= cap + 5; k++) {
    const a = off(off(road.centre, road.side, 8 * side), road.dir, -12 + (k % 8) * 3);
    await trail(page, a, off(a, road.side, 14 * side));
  }
  const full = await stats(page);
  expect(full.emitted).toBeGreaterThan(cap);
  expect(full.live).toBe(cap);
  expect(full.drawn).toBe(cap);

  // Their life ends: none left, nothing drawn.
  const faded = await page.evaluate(
    (s) => (window.__DS__ as unknown as Hook).footprints.age(s),
    full.lifeS + 1,
  );
  expect(faded.live).toBe(0);
  expect(faded.drawn).toBe(0);

  // Dry (a clear night): the forest floor takes none.
  await page.evaluate(() => window.__DS__?.setWeather('clear', 0));
  const wet = await stats(page);
  expect(await trail(page, road.centre, off(road.centre, road.side, 24 * side))).toBe(0);
  expect((await stats(page)).refused.dry).toBeGreaterThan(wet.refused.dry);
  expect(consoleErrors).toEqual([]);
});

type CreatureInfo = { id: string; state: string; pos: [number, number, number] };

/**
 * A Chudail walking the forest floor in the rain leaves prints behind her: on her path, feet
 * alternating, toes pointing back the way she came.
 */
test('a walking Chudail leaves backward prints behind her', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold; CI simulates in software');
  await openGame(page, renderer, 'level=world&spawn=sthaan-highway&time=22:30&weather=rain');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  const road = await highwayNearPlayer(page);
  // Into the forest on the side that takes prints, 18 m off the road.
  let side = 1;
  for (const s of [1, -1]) {
    const laid = await trail(
      page,
      off(road.centre, road.side, 6 * s),
      off(road.centre, road.side, 24 * s),
    );
    if (laid > 0) {
      side = s;
      break;
    }
  }
  await page.evaluate(() => (window.__DS__ as unknown as Hook).footprints.clear());
  const stand = off(road.centre, road.side, 18 * side);
  await page.evaluate(([x, z]) => {
    const y = window.__DS__?.terrain.heightAt(x, z) ?? 0;
    window.__DS__?.teleport([x, y + 0.1, z]);
  }, stand);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => window.__DS__?.nav.want(true));
  await expect
    .poll(
      () =>
        page.evaluate(
          ([x, z]) => window.__DS__?.nav.ready(x, z) ?? false,
          off(stand, road.dir, 20),
        ),
      POLL,
    )
    .toBe(true);
  await page.evaluate(() => window.__DS__?.creatures.fixRoll(0.99));
  // 20 m along the forest, parallel to the road: she comes to the player's noise over its floor.
  const id = await page.evaluate(
    ([x, z]) => {
      const y = window.__DS__?.terrain.heightAt(x, z) ?? 0;
      return window.__DS__?.spawn('chudail', [x, y, z]) ?? null;
    },
    off(stand, road.dir, 20),
  );
  expect(id).toBeTruthy();
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__DS__?.creatures.noise(40));
      return (await stats(page)).live;
    }, POLL)
    .toBeGreaterThanOrEqual(3);

  const { prints, her } = await page.evaluate((cid) => {
    const list = window.__DS__?.creatures.list() as CreatureInfo[] | undefined;
    return {
      prints: (window.__DS__ as unknown as Hook).footprints.list(64),
      her: list?.find((c) => c.id === cid) ?? null,
    };
  }, id as string);
  expect(her).not.toBeNull();
  // The newest print lies on her way, behind her.
  const newest = prints[prints.length - 1] as Print;
  const herPos = (her as CreatureInfo).pos;
  expect(Math.hypot(newest.pos[0] - herPos[0], newest.pos[2] - herPos[2])).toBeLessThan(6);
  // Every print's toes point back along the trail (to the print before it).
  for (let i = 1; i < prints.length; i++) {
    const a = prints[i - 1] as Print;
    const b = prints[i] as Print;
    const step = [b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]];
    const len = Math.hypot(step[0] ?? 0, step[1] ?? 0);
    if (len < 0.3 || len > 2) continue; // a break in her walk (a refused step, a turn on the spot)
    const yaw = (b.yawDeg * Math.PI) / 180;
    const toeAlongStep = (-Math.sin(yaw) * (step[0] ?? 0) - Math.cos(yaw) * (step[1] ?? 0)) / len;
    expect(toeAlongStep).toBeLessThan(-0.5);
  }
  expect(consoleErrors).toEqual([]);
});
