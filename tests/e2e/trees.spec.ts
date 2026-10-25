import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  openGame,
  playerState,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// The open world's trees (BUILD_PLAN P5.3): instanced around the player from the chunks' scatter,
// and solid: a trunk stops the player (pooled capsule colliders near the player).

const CI = !!process.env.CI;

const trees = (page: Page) => page.evaluate(() => window.__DS__?.state().trees);

test('grows the forest round the player and stops them at a trunk', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(CI, 'software GL; the world compiles and streams slowly');
  await openGame(page, renderer, 'level=world');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  const loaded = await trees(page);
  expect(loaded?.chunks).toBeGreaterThan(20);
  expect(loaded?.impostors).toBeGreaterThan(500);

  // Into the forest west of town; then 4 m from the nearest trunk, facing it.
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.teleport([-520, ds.terrain.heightAt(-520, -100), -100]);
  });
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  const tree = await page.evaluate(() => window.__DS__?.trees.nearest(-520, -100) ?? null);
  expect(tree).not.toBeNull();
  const [tx, , tz, radius] = tree ?? [0, 0, 0, 0];
  const start = await page.evaluate(
    ([x, z]) => {
      const ds = window.__DS__;
      if (!ds) return null;
      // Approach from whichever side of the trunk the player is on.
      const feet = ds.state().player?.feet ?? [x, 0, z];
      const dx = feet[0] - x;
      const dz = feet[2] - z;
      const len = Math.hypot(dx, dz) || 1;
      const sx = x + (dx / len) * 4;
      const sz = z + (dz / len) * 4;
      // Yaw 0 faces −z; facing (fx, fz) is atan2(−fx, −fz).
      const yawDeg = (Math.atan2(-(x - sx), -(z - sz)) * 180) / Math.PI;
      ds.teleport([sx, ds.terrain.heightAt(sx, sz), sz], { yawDeg, pitchDeg: 0 });
      return [sx, sz] as const;
    },
    [tx, tz] as const,
  );
  expect(start).not.toBeNull();
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  // The colliders refresh four times a second.
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  await page.waitForTimeout(CI ? 8000 : 3500);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  const end = (await playerState(page))?.feet ?? [0, 0, 0];
  const [sx = 0, sz = 0] = start ?? [];
  // Still on the near side of the trunk, against its surface (feet capsule ≈ 0.3 m).
  const toTree = Math.hypot(end[0] - tx, end[2] - tz);
  const along = ((end[0] - tx) * (sx - tx) + (end[2] - tz) * (sz - tz)) / 4;
  test.info().annotations.push({
    type: 'trunk',
    description: JSON.stringify({ toTree, along, radius }),
  });
  expect(toTree).toBeGreaterThan(radius + 0.15);
  expect(toTree).toBeLessThan(3.5);
  expect(along).toBeGreaterThan(0);
  expect((await trees(page))?.colliders).toBeGreaterThan(5);
  expect(consoleErrors).toEqual([]);
});
