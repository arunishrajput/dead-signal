import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

const FIXED_STEP_S = 1 / 60;
const LIMIT_FPS = 24;
const WINDOW_MS = 2000;

const sample = (page: Page) =>
  page.evaluate(() => ({ state: window.__DS__?.state(), atMs: performance.now() }));

test('physics steps at a fixed 60 Hz with the loop throttled to 24 FPS', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate((fps) => window.__DS__?.frameLimit(fps), LIMIT_FPS);
  // Let the limiter settle before measuring.
  await page.waitForTimeout(300);
  const a = await sample(page);
  await page.waitForTimeout(WINDOW_MS);
  const b = await sample(page);
  await page.evaluate(() => window.__DS__?.frameLimit(null));

  const wallS = (b.atMs - a.atMs) / 1000;
  const frames = (b.state?.sim?.frame ?? 0) - (a.state?.sim?.frame ?? 0);
  const steps = (b.state?.physics?.steps ?? 0) - (a.state?.physics?.steps ?? 0);
  const simS = (b.state?.sim?.elapsedS ?? 0) - (a.state?.sim?.elapsedS ?? 0);
  // Only a machine slower than ~16 FPS (CI's software GL) drops time, at the substep cap.
  const droppedS = (b.state?.sim?.droppedS ?? 0) - (a.state?.sim?.droppedS ?? 0);
  test.info().annotations.push({
    type: 'physics',
    description: JSON.stringify({ wallS, frames, steps, simS, droppedS }),
  });

  expect(frames / wallS).toBeLessThanOrEqual(LIMIT_FPS + 1);
  expect(steps).toBeGreaterThan(0);
  // Every simulated second that wasn't dropped is exactly 60 physics steps (± one step of phase).
  expect(Math.abs(steps * FIXED_STEP_S - (simS - droppedS))).toBeLessThanOrEqual(
    FIXED_STEP_S * 1.01,
  );
  expect(consoleErrors).toEqual([]);
});

test('the greybox level loads its colliders and surfaces', async ({ page, renderer }) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  // Ray casts need a physics step after the colliders exist (Rapier updates its query pipeline
  // when it steps); under load the first one can land just after `playing`.
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.level.castDown(-8.5, -8.5)?.y))
    .toBeDefined();
  const level = await page.evaluate(() => ({
    id: window.__DS__?.level.id,
    colliders: window.__DS__?.state().physics?.colliders ?? 0,
    stairs: window.__DS__?.level.castDown(-8.5, -8.5),
    puddle: window.__DS__?.level.castDown(10, 11),
  }));
  expect(level.id).toBe('level:greybox');
  expect(level.colliders).toBeGreaterThan(40);
  expect(level.stairs?.y).toBeCloseTo(1.8, 2);
  expect(level.stairs?.surface).toBe('wood');
  expect(level.puddle?.surface).toBe('puddle');
});
