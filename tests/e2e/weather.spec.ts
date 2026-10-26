import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Weather and fog (BUILD_PLAN P7.1–P7.2): `?weather=` holds a state; the Director (here the debug
// hook) changes it at once or over a blend, and back to the night's schedule; the world follows:
// cloud cover, the key light through the clouds, the wind, the fog's haze and ground layer, and
// the volumetric light the torch throws into it (P7.3).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 5_000 };
const state = (page: Page) => page.evaluate(() => window.__DS__?.state());

test('holds ?weather=, follows the Director, and drives the sky, wind and fog', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&time=22:00&weather=fog-bank');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Held from the URL: a fog bank, the schedule suspended.
  const bank = await state(page);
  expect(bank?.weather?.target).toBe('fog-bank');
  expect(bank?.weather?.overridden).toBe(true);
  expect(bank?.weather?.progress).toBe(1);
  await expect.poll(async () => (await state(page))?.atmosphere?.fog?.layer, POLL).toBe(0.06);
  expect(bank?.atmosphere?.fog?.on).toBe(true);

  // The storm at once: closed cloud, the moon dimmed, a gale, rain haze.
  await page.evaluate(() => window.__DS__?.setWeather('storm'));
  await expect.poll(async () => (await state(page))?.atmosphere?.cloudCover, POLL).toBe(1);
  const storm = await state(page);
  expect(storm?.weather?.values.rain).toBe(1);
  expect(storm?.weather?.wetness).toBe(1);
  expect(storm?.atmosphere?.fog?.haze).toBe(0.01);
  await expect.poll(async () => (await state(page))?.wind?.strength, POLL).toBe(1.1);

  // Back to the schedule (Night 1, 22:00: rain), blending over a few seconds of play.
  await page.evaluate(() => window.__DS__?.weather.release(4));
  await expect.poll(async () => (await state(page))?.weather?.target, POLL).toBe('rain');
  expect((await state(page))?.weather?.overridden).toBe(false);
  await expect
    .poll(async () => (await state(page))?.weather?.progress, { timeout: CI ? 120_000 : 15_000 })
    .toBe(1);
  expect((await state(page))?.weather?.values.rain).toBe(0.7);

  // The torch's beam in the rain (P7.3): it joins the volumetric light. Lights are packed as the
  // pipeline draws, and CI doesn't draw (software GL), so that part runs locally.
  expect(await page.evaluate(() => window.__DS__?.post.active())).toContain('volumetric');
  await page.evaluate(() => window.__DS__?.input.press('flashlight'));
  if (!CI) {
    await expect
      .poll(async () => (await state(page))?.volumetric?.lights ?? 0, POLL)
      .toBeGreaterThan(0);
  }
  expect(consoleErrors).toEqual([]);
});
