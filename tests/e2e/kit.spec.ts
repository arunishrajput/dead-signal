import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The building kit showcase (P10.1, `?level=kit`): every piece and three assembled samples,
// batched into one mesh per surface slot, with colliders on the Rapier world. State only (no pixel
// reads), so it runs on CI's software GL too.

/** `__DS__.kit.stats()` (game/level/KitShowcase.tsx); not in the fixtures' hook type. */
type KitStats = {
  ready: boolean;
  pieces: number;
  draws: number;
  triangles: number;
  colliders: number;
  perSlot: Record<string, number>;
};

const SLOTS = ['paint', 'masonry', 'concrete', 'wood', 'metal', 'tin', 'slate', 'glass'];
const WALL_M = 0.23;
/** The house's footprint is 7 m along x (game/buildings/kit-showcase.ts). */
const HOUSE_W = 7;
/** Textures load and eight slot materials compile after play starts; slow on software GL. */
const READY_MS = process.env.CI ? 90_000 : 30_000;

const kitStats = (page: Page): Promise<KitStats | undefined> =>
  page.evaluate(() =>
    (window.__DS__ as unknown as { kit?: { stats(): KitStats } } | undefined)?.kit?.stats(),
  );

const castDown = (page: Page, x: number, z: number) =>
  page.evaluate((at) => window.__DS__?.level.castDown(at.x, at.z), { x, z });

const markers = (page: Page) =>
  page.evaluate(() => window.__DS__?.level.markers ?? ({} as Record<string, number[]>));

test('draws every kit slot in one batch each, with colliders', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(!!process.env.CI, 'software GL: textures and eight slot materials compile in play');
  await openGame(page, renderer, 'level=kit');
  await startGame(page);
  await expect.poll(async () => (await kitStats(page))?.ready, { timeout: READY_MS }).toBe(true);
  const stats = await kitStats(page);
  expect(Object.keys(stats?.perSlot ?? {}).sort()).toEqual([...SLOTS].sort());
  for (const slot of SLOTS) expect(stats?.perSlot[slot], slot).toBeGreaterThan(0);
  // One draw per slot, however many pieces.
  expect(stats?.draws).toBe(SLOTS.length);
  expect(stats?.pieces).toBeGreaterThan(40);
  expect(stats?.colliders).toBeGreaterThan(100);

  // Rays land on the roofs: the house's slate ridge and the shack's tin.
  const m = await markers(page);
  const [hx = 0, , hz = 0] = m.house ?? [];
  const [sx = 0, , sz = 0] = m.shack ?? [];
  await expect.poll(async () => (await castDown(page, hx + 3.5, hz + 2.5))?.y).toBeGreaterThan(6.5);
  const shack = await castDown(page, sx + 2, sz + 1.5);
  expect(shack?.surface).toBe('tin');
  expect(shack?.y).toBeGreaterThan(2.4);
  expect(consoleErrors).toEqual([]);
});

test('stops the player at a kit wall', async ({ page, renderer, consoleErrors }) => {
  test.slow(!!process.env.CI, 'software GL');
  await openGame(page, renderer, 'level=kit');
  await startGame(page);
  await simulateOnlyOnCI(page);
  const m = await markers(page);
  const [hx = 0] = m.house ?? [];
  const side = m.houseSide ?? [0, 0, 0];
  // The colliders exist once a ray finds the house.
  await expect
    .poll(async () => (await castDown(page, hx + 3.5, side[2] ?? 0))?.y)
    .toBeGreaterThan(6);
  // Face the house's solid +x wall from 1.5 m out (yaw 90° faces −x) and walk into it.
  await page.evaluate(
    (at) => window.__DS__?.teleport(at as [number, number, number], { yawDeg: 90 }),
    side,
  );
  const start = await page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0);
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  // Two simulated seconds: walking pace covers the 1.2 m to the wall well within that.
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(start + 2);
  const feet = await page.evaluate(() => window.__DS__?.state().player?.feet);
  await page.evaluate(() => window.__DS__?.input.release('moveForward'));
  const face = hx + HOUSE_W + WALL_M / 2;
  const x = feet?.[0] ?? Number.NaN;
  // It walked up to the wall (a capsule's radius off its face) and no further.
  expect(x).toBeGreaterThan(face + 0.15);
  expect(x).toBeLessThan(face + 0.45);
  expect(consoleErrors).toEqual([]);
});
