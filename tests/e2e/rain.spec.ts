import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Rain (BUILD_PLAN P7.4): it falls round the camera as heavily as the weather says, splashes where
// it lands, and never indoors: the greybox room is a shelter (no drops, no splashes inside, and
// the torch's volume thins there).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 5_000 };
const rain = (page: Page) => page.evaluate(() => window.__DS__?.state().rain);

test('rains outside and never in the greybox room', async ({ page, renderer, consoleErrors }) => {
  test.slow(CI, '45–60 s on CI’s software GL: past 60 s on a slow runner (P9 close)');
  await openGame(page, renderer, 'level=greybox&weather=storm');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded, 10_000);

  // Outside, a storm: every drop falls, splashes land.
  await page.evaluate(() => window.__DS__?.teleport([24, 0, 2], { yawDeg: 0, pitchDeg: 0 }));
  const out = await rain(page);
  expect(out?.intensity).toBe(1);
  expect(out?.active).toBe(out?.drops);
  expect(out?.shelters).toBe(2);
  expect(out?.sheltered).toBe(false);
  await expect.poll(async () => (await rain(page))?.splashes ?? 0, POLL).toBeGreaterThan(0);

  // Pixels (local: CI draws in software): paused (everything holds still; the pause screen sits
  // over both frames alike), showing the rain changes nothing inside the room, facing its back
  // wall, and does outside. Grain is off, so only rain could differ.
  if (!CI) {
    await page.evaluate(() => window.__DS__?.post.toggle('grain', false));
    // The pause's static (P12.7) holds still with Reduce Motion, so two frames under it compare.
    await page.evaluate(() =>
      window.__DS__?.settings.update({ accessibility: { reduceMotion: true } }),
    );
    const frames = (n: number) =>
      page.evaluate(async (count) => {
        for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
      }, n);
    const rainChangesTheView = async (): Promise<boolean> => {
      await frames(20);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('pause-screen')).toBeVisible();
      await page.evaluate(() => window.__DS__?.rain.visible(false));
      await frames(10);
      const dry = await page.screenshot();
      await page.evaluate(() => window.__DS__?.rain.visible(true));
      await frames(10);
      const wet = await page.screenshot();
      await page.getByRole('button', { name: 'Resume' }).click();
      await expect(page.getByTestId('pause-screen')).toBeHidden();
      return !dry.equals(wet);
    };
    // The room's centre, looking at its closed west wall (yaw 90° faces −x).
    await page.evaluate(() => window.__DS__?.teleport('roomCenter', { yawDeg: 90, pitchDeg: 0 }));
    expect(await rainChangesTheView()).toBe(false);
    await page.evaluate(() => window.__DS__?.teleport([24, 0, 2], { yawDeg: 0, pitchDeg: 10 }));
    expect(await rainChangesTheView()).toBe(true);
  }

  // Inside: sheltered, and the volume's medium thins under the roof.
  await simulateOnlyOnCI(page);
  await page.evaluate(() => window.__DS__?.teleport('roomCenter', { yawDeg: 90, pitchDeg: 0 }));
  await expect.poll(async () => (await rain(page))?.sheltered, POLL).toBe(true);
  await expect
    .poll(async () => (await page.evaluate(() => window.__DS__?.state().volumetric))?.inside, POLL)
    .toBe(1);
  expect(consoleErrors).toEqual([]);
});
