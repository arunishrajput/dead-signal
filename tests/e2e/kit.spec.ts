import type { Page } from '@playwright/test';
import {
  expect,
  flowState,
  LOAD_TIMEOUT_MS,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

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

/**
 * `startGame` with this spec's patience: on CI the first frames after the click take long enough
 * here that the fixture's 30 s poll for `playing` ran out (P10.8).
 */
async function startKit(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: READY_MS });
  await expect.poll(() => flowState(page), { timeout: READY_MS }).toBe('playing');
}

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
  await startKit(page);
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
  await expect
    .poll(async () => (await castDown(page, hx + 3.5, hz + 2.5))?.y, { timeout: READY_MS })
    .toBeGreaterThan(6.5);
  const shack = await castDown(page, sx + 2, sz + 1.5);
  expect(shack?.surface).toBe('tin');
  expect(shack?.y).toBeGreaterThan(2.4);
  expect(consoleErrors).toEqual([]);
});

test('stops the player at a kit wall', async ({ page, renderer, consoleErrors }) => {
  test.slow(!!process.env.CI, 'software GL');
  await openGame(page, renderer, 'level=kit');
  await startKit(page);
  await simulateOnlyOnCI(page);
  const m = await markers(page);
  const [hx = 0] = m.house ?? [];
  const side = m.houseSide ?? [0, 0, 0];
  // The colliders exist once a ray finds the house.
  await expect
    .poll(async () => (await castDown(page, hx + 3.5, side[2] ?? 0))?.y, { timeout: READY_MS })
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
    .poll(() => page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0), {
      timeout: READY_MS,
    })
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

/** `__DS__.prefab.stats()` (game/level/KitShowcase.tsx): the P10.2 test prefab's build. */
type PrefabStats = {
  done: boolean;
  shown: boolean;
  slices: number;
  steps: number;
  maxSliceMs: number;
  maxStepMs: number;
  totalMs: number;
  pieces: number;
  triangles: number;
  colliders: number;
  rooms: number;
  doors: number;
  props: number;
  draws: number;
  bounds: { min: number[]; max: number[] } | null;
};

const prefabStats = (page: Page): Promise<PrefabStats | undefined> =>
  page.evaluate(() =>
    (
      window.__DS__ as unknown as { prefab?: { stats(): PrefabStats } } | undefined
    )?.prefab?.stats(),
  );

/** The 2 ms frame budget plus one piece. */
const MAX_SLICE_MS = 2.5;

test('builds the test prefab in 2 ms slices', async ({ page, renderer, consoleErrors }) => {
  test.slow(!!process.env.CI, 'software GL: textures and eight slot materials compile in play');
  await openGame(page, renderer, 'level=kit');
  await startKit(page);
  await expect.poll(async () => (await prefabStats(page))?.done, { timeout: READY_MS }).toBe(true);
  const stats = await prefabStats(page);
  expect(stats?.pieces).toBeGreaterThan(30);
  // Sliced: more than one frame, a step per piece at least (the expansion and each slot's batch
  // on top). None over the budget by more than a piece, on a machine whose clock says so: a
  // wall-clock peak on CI's shared runner read 4–13 ms and proved nothing (P10.8).
  expect(stats?.slices).toBeGreaterThan(1);
  expect(stats?.steps).toBeGreaterThan(stats?.pieces ?? Number.POSITIVE_INFINITY);
  if (!process.env.CI) {
    expect(stats?.maxSliceMs, JSON.stringify(stats)).toBeLessThanOrEqual(MAX_SLICE_MS);
  }
  expect(stats?.rooms).toBeGreaterThanOrEqual(2);
  expect(stats?.doors).toBeGreaterThanOrEqual(2);
  expect(stats?.colliders).toBeGreaterThan(100);

  // Shown with the kit materials once they compile, and its colliders on the world: a ray lands
  // on the house's slate roof (POI x 3.5, z 2.5 at the marker, turned −90°: world x − 2.5,
  // z + 3.5).
  await expect.poll(async () => (await prefabStats(page))?.shown, { timeout: READY_MS }).toBe(true);
  const m = await markers(page);
  const [px = 0, , pz = 0] = m.prefab ?? [];
  // Rapier's queries see new colliders after the next physics step.
  await expect
    .poll(async () => (await castDown(page, px - 2.5, pz + 3.5))?.y, { timeout: READY_MS })
    .toBeGreaterThan(6.5);
  expect((await castDown(page, px - 2.5, pz + 3.5))?.surface).toBe('stone');
  expect(consoleErrors).toEqual([]);
});
