import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Ambient particles (BUILD_PLAN P7.7): dust in shelters and drips from their eaves while it's wet
// (the greybox room), fireflies on clear nights and mist over the river (the open world).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 5_000 };
const particles = (page: Page) => page.evaluate(() => window.__DS__?.state().particles);

test('drips from the room’s eaves while wet, and fills it with dust the torch shows', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(CI, 'draws the room in software on CI: ~60 s since P9 added audio to every load');
  await openGame(page, renderer, 'level=greybox&weather=storm');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded, 10_000);
  await page.evaluate(() => window.__DS__?.teleport('roomCenter', { yawDeg: 100, pitchDeg: 10 }));
  await expect.poll(async () => (await particles(page))?.drips ?? 0, POLL).toBeGreaterThan(40);
  const wet = await particles(page);
  expect(wet?.dripping).toBe(1);
  expect(wet?.dust).toBeGreaterThan(0);
  // No open world: no fireflies, no river.
  expect(wet?.fireflies).toBe(0);
  expect(wet?.mist).toBeNull();

  // Pixels (local: CI draws in software): paused, the torch on, facing the back wall, the dust
  // in the beam changes the picture. Grain and rain are off, so only particles could differ.
  if (!CI) {
    await page.evaluate(() => {
      window.__DS__?.post.toggle('grain', false);
      window.__DS__?.rain.visible(false);
      window.__DS__?.input.press('flashlight');
    });
    await page.evaluate(async () => {
      for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r));
    });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-screen')).toBeVisible();
    const frames = (n: number) =>
      page.evaluate(async (count) => {
        for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
      }, n);
    await page.evaluate(() => window.__DS__?.particles.visible(false));
    await frames(10);
    const clean = await page.screenshot();
    await page.evaluate(() => window.__DS__?.particles.visible(true));
    await frames(10);
    const dusty = await page.screenshot();
    expect(dusty.equals(clean)).toBe(false);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByTestId('pause-screen')).toBeHidden();
  }

  // Dry weather and dry surfaces: the eaves stop.
  await simulateOnlyOnCI(page);
  await page.evaluate(() => {
    window.__DS__?.setWeather('clear');
    window.__DS__?.weather.wetness(0);
  });
  await expect.poll(async () => (await particles(page))?.dripping, POLL).toBe(0);
  expect(consoleErrors).toEqual([]);
});

test('brings fireflies out on clear nights only, and mist over the river', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // The default spawn (the dhaba): CI's software GL draws the river valley far too slowly, and
  // these are the system's numbers, wherever the player stands.
  await openGame(page, renderer, 'level=world&time=21:30&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  await expect
    .poll(async () => (await particles(page))?.firefliesOut ?? 0, POLL)
    .toBeGreaterThan(0.8);
  const night = await particles(page);
  expect(night?.fireflies).toBeGreaterThan(0);
  expect(night?.mist).toBeGreaterThan(0.4);

  // Rain puts them out; a fog bank (no rain) thickens the river's mist to the full.
  await page.evaluate(() => window.__DS__?.setWeather('rain'));
  await expect.poll(async () => (await particles(page))?.firefliesOut, POLL).toBe(0);
  await page.evaluate(() => window.__DS__?.setWeather('fog-bank'));
  await expect.poll(async () => (await particles(page))?.mist ?? 0, POLL).toBeGreaterThan(0.9);
  // Daylight puts them out too, and thins the mist.
  await page.evaluate(() => {
    window.__DS__?.setWeather('clear');
    window.__DS__?.time.set({ hhmm: '12:00' });
  });
  await expect.poll(async () => (await particles(page))?.firefliesOut, POLL).toBe(0);
  expect((await particles(page))?.mist).toBeLessThan(0.4);
  expect(consoleErrors).toEqual([]);
});
