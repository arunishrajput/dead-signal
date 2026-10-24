import { expect, expectPlayer, openGame, playerState, startGame, test } from './fixtures.ts';

// The whole player stack through __DS__.input (input → intent → controller → camera) on each
// backend. The controller's edge cases are covered headless in controller.rapier.test.ts.

test('walks up the 0.18 m stairs and is stopped by the 0.4 m ones', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer);
  await startGame(page);
  await page.evaluate(() => window.__DS__?.teleport('stairsLowBottom', { yawDeg: 0 }));
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  await expectPlayer(page, (p) => p.feet[1] > 1.75 && p.grounded);
  await page.evaluate(() => window.__DS__?.input.releaseAll());

  await page.evaluate(() => window.__DS__?.teleport('stairsHighBottom', { yawDeg: 0 }));
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  await page.waitForTimeout(2000);
  const blocked = await playerState(page);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  expect(blocked?.feet[1]).toBeLessThan(0.1);
  expect(blocked?.feet[2]).toBeGreaterThan(-4);
  expect(consoleErrors).toEqual([]);
});

test('crouches through the low tunnel and stands up after it', async ({ page, renderer }) => {
  await openGame(page, renderer);
  await startGame(page);
  await page.evaluate(() => window.__DS__?.teleport('tunnelEntrance', { yawDeg: 0 }));
  await page.evaluate(() => {
    window.__DS__?.input.press('crouch');
    window.__DS__?.input.hold('moveForward');
  });
  await expectPlayer(page, (p) => p.stance === 'crouching' && p.feet[2] < -6.5);
  // Toggling crouch off under the roof keeps the player crouched until there's headroom.
  await page.evaluate(() => window.__DS__?.input.press('crouch'));
  await expectPlayer(page, (p) => !p.wantsCrouch);
  expect((await playerState(page))?.stance).toBe('crouching');
  await expectPlayer(page, (p) => p.feet[2] < -10.2 && p.stance === 'standing', 15_000);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  await page.screenshot({ path: test.info().outputPath('after-tunnel.png') });
});
