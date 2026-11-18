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

// The streamed open world (BUILD_PLAN P4.3–P4.6): it loads around the spawn behind the loading
// screen, the player stands on terrain colliders, walks without falling through, and a teleport
// into ground that hasn't streamed yet holds the player until its collider exists. The long walk
// runs headless in terrain-walk.rapier.test.ts.

const CI = !!process.env.CI;
/** Feet deeper than this under the terrain count as falling through (skin + triangle error). */
const FALL_THROUGH_M = 0.3;

const streaming = (page: Page) => page.evaluate(() => window.__DS__?.state().streaming);

/** How far the feet are under the terrain's height there (negative: above). */
const depthBelowGround = (page: Page) =>
  page.evaluate(() => {
    const ds = window.__DS__;
    const feet = ds?.state().player?.feet;
    if (!ds || !feet) return Number.NaN;
    return ds.terrain.heightAt(feet[0], feet[2]) - feet[1];
  });

test('loads the spawn area, then walks the highway without falling through', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // Behind the loading screen: the spawn area is built, with colliders under the player.
  const loaded = await streaming(page);
  expect(loaded?.physicsColliders).toBeGreaterThan(4);
  expect(loaded?.chunks.active).toBeGreaterThan(20);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  expect(Math.abs(await depthBelowGround(page))).toBeLessThan(0.1);
  // The highway starts at the dhaba: its road pieces show with the spawn's chunks (P5.1).
  const roads = await page.evaluate(() => window.__DS__?.state().roads);
  expect(roads?.shown).toBeGreaterThan(0);
  expect(roads?.textured).toBe(true);

  // Sprint into the valley (north-east, down the highway's first bends) for a while.
  const start = (await playerState(page))?.feet ?? [0, 0, 0];
  await page.evaluate(() => {
    window.__DS__?.teleport('spawn', { yawDeg: -135 });
    window.__DS__?.input.hold('moveForward');
    window.__DS__?.input.hold('sprint');
  });
  let deepest = Number.NEGATIVE_INFINITY;
  let maxColliders = 0;
  const walkMs = CI ? 20_000 : 12_000;
  const until = Date.now() + walkMs;
  while (Date.now() < until) {
    deepest = Math.max(deepest, await depthBelowGround(page));
    maxColliders = Math.max(maxColliders, (await streaming(page))?.pooledColliders ?? 0);
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  const end = (await playerState(page))?.feet ?? start;
  test.info().annotations.push({
    type: 'walk',
    description: JSON.stringify({
      deepest,
      maxColliders,
      moved: Math.hypot(end[0] - start[0], end[2] - start[2]),
    }),
  });
  expect(deepest).toBeLessThan(FALL_THROUGH_M);
  expect(Math.hypot(end[0] - start[0], end[2] - start[2])).toBeGreaterThan(15);
  expect(maxColliders).toBeLessThan(40);
  expect(consoleErrors).toEqual([]);
});

test('holds the player after a teleport until the ground there has streamed in', async ({
  page,
  renderer,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);

  // 1.5 km away, with streaming paused: nothing has streamed there, so the player waits.
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.terrain.streaming(false);
    const [x, , z] = ds.level.markers.haveli ?? [0, 0, 0];
    ds.teleport([x, ds.terrain.heightAt(x, z) + 0.05, z]);
  });
  // On CI a state read can wait several software-drawn frames (the P12 close's runner: 5 s ran out).
  await expectPlayer(page, (p) => p.held, CI ? 30_000 : 5_000);
  await page.waitForTimeout(500);
  const waiting = await playerState(page);
  expect(waiting?.held).toBe(true);
  expect(Math.abs(await depthBelowGround(page))).toBeLessThan(0.1);
  // Streaming resumes: the collider there comes first and the player stands on the haveli's pad.
  await page.evaluate(() => window.__DS__?.terrain.streaming(true));
  await expectPlayer(page, (p) => !p.held && p.grounded, 20_000);
  expect(Math.abs(await depthBelowGround(page))).toBeLessThan(0.1);
});

test('keeps the player inside the playable area and recovers them from outside', async ({
  page,
  renderer,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  const bounds = () => page.evaluate(() => window.__DS__?.state().bounds);

  // 20 m from the west edge (−950 m) on the low SW pass, sprinting west (yaw 90° faces −x).
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.teleport([-930, ds.terrain.heightAt(-930, -800), -800], { yawDeg: 90 });
  });
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  const before = (await bounds())?.recoveries ?? 0;
  await page.evaluate(() => {
    window.__DS__?.input.hold('moveForward');
    window.__DS__?.input.hold('sprint');
  });
  await expectPlayer(page, (p) => p.feet[0] < -945, 15_000);
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  const atWall = await playerState(page);
  expect(atWall?.feet[0]).toBeGreaterThan(-950.5);
  const edge = await bounds();
  expect(edge?.edge).toBeGreaterThan(0.95);
  expect(edge?.edgeHaze).toBeGreaterThan(0.02);
  expect(edge?.recoveries).toBe(before);

  // Put outside the square, then under the ground: both times back to a safe spot inside.
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.teleport([-1000, ds.terrain.heightAt(-1000, -800), -800]);
  });
  await expectPlayer(page, (p) => p.feet[0] > -950, 5_000);
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.teleport([-900, ds.terrain.heightAt(-900, -780) - 20, -780]);
  });
  await expect.poll(() => depthBelowGround(page), { timeout: 5_000 }).toBeLessThan(1);
  expect((await playerState(page))?.feet[0]).toBeGreaterThan(-950);
  expect((await bounds())?.recoveries).toBe(before + 2);
});
