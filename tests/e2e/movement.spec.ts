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

// BUILD_PLAN P2.9: drive the player through __DS__.input like a person would (turn with the look
// input, hold keys) and check where it ends up. Stairs, the tunnel, the camera and the torch are in
// player.spec.ts.

/**
 * Turns toward a marker through the look input and walks until within `within` m, steering every
 * animation frame inside the page (polling from the test is too coarse: it overshoots and circles).
 */
async function walkTo(page: Page, target: string, within = 0.4): Promise<void> {
  const arrived = await page.evaluate(
    async ({ name, radius }) => {
      const ds = window.__DS__;
      const marker = ds?.level.markers[name];
      if (!ds || !marker) return false;
      const [tx, , tz] = marker;
      const end = performance.now() + 20_000;
      ds.input.hold('moveForward');
      try {
        while (performance.now() < end) {
          const p = ds.state().player;
          if (p) {
            const dx = tx - p.feet[0];
            const dz = tz - p.feet[2];
            if (Math.hypot(dx, dz) < radius) return true;
            // three.js yaw: forward is (−sin yaw, −cos yaw); look +x turns right (lowers yaw).
            const want = Math.atan2(-dx, -dz);
            const yaw = (p.yawDeg * Math.PI) / 180;
            ds.input.look(-Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)), 0);
          }
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        return false;
      } finally {
        ds.input.releaseAll();
      }
    },
    { name: target, radius: within },
  );
  expect(arrived, `reached ${target}`).toBe(true);
}

test('walks from the spawn to the gravel patch by turning and walking', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(!!process.env.CI, '45–60 s on CI’s software GL: past 60 s on a slow runner (P9 close)');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await walkTo(page, 'gravel');
  await expectPlayer(page, (p) => p.grounded && p.surface === 'gravel');
  await walkTo(page, 'mud');
  await expectPlayer(page, (p) => p.surface === 'mud');
  await page.screenshot({ path: test.info().outputPath('walked-to-mud.png') });
  expect(consoleErrors).toEqual([]);
});

test('sprints until exhausted, walks while breathing hard, and recovers', async ({
  page,
  renderer,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => {
    window.__DS__?.teleport('laneStart', { yawDeg: -90 });
    window.__DS__?.input.hold('moveForward');
    window.__DS__?.input.hold('sprint');
  });
  await expectPlayer(page, (p) => p.sprinting && p.speedMps > 5.1);
  expect((await playerState(page))?.noiseRadiusM).toBeGreaterThan(15);
  // 100 stamina at 14/s: exhausted after ~6.4 s of sprinting.
  await expectPlayer(page, (p) => p.exhausted, 20_000);
  // Still holding sprint, but only walking now, and breathing loudly.
  await expectPlayer(page, (p) => !p.sprinting && p.speedMps < 1.7);
  await page.screenshot({ path: test.info().outputPath('exhausted.png') });
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  await expectPlayer(page, (p) => p.speedMps === 0 && p.noiseRadiusM >= 6);
  // Recovers at 35 stamina: 1.2 s delay, then ~3 s of regen.
  await expectPlayer(page, (p) => !p.exhausted && p.stamina >= 35, 20_000);
});
