import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The vertical slice (BUILD_PLAN P8.6, `?level=slice`): the Atmospheric Walk starts at the dhaba
// junction at 18:30 on Night 1 in a drizzle; walking down the highway builds the rain, then the
// storm; under the bazaar approach's lamps they go out and a lightning flash shows a figure on
// the road, gone with the flash. State only (CI draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 10_000 };
const state = (page: Page) => page.evaluate(() => window.__DS__?.state());

/** Puts the player `m` along the highway, facing down it. */
async function walkTo(page: Page, m: number): Promise<void> {
  await page.evaluate((along) => {
    const ds = window.__DS__;
    const at = ds?.slice.at(along);
    if (!ds || !at) return;
    ds.teleport([at[0], at[1], at[2]], { yawDeg: at[3], pitchDeg: 2 });
  }, m);
}

test('walks from the junction into the storm and the reveal', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world compiles cold in each fresh worker; CI draws in software');
  await openGame(page, renderer, 'level=slice');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);

  // The walk ticks at 10 Hz: its first stage (the drizzle, at the junction) fires on its first.
  await expect.poll(async () => (await state(page))?.slice?.stage, POLL).toBe(1);
  const start = await state(page);
  expect(start?.time?.night).toBe(1);
  expect(start?.time?.hhmm).toMatch(/^18:3\d$/);
  expect(start?.weather?.target).toBe('drizzle');
  expect(start?.slice?.figure).toBe(false);

  await walkTo(page, 300);
  await expect.poll(async () => (await state(page))?.slice?.stage, POLL).toBe(2);
  expect((await state(page))?.weather?.target).toBe('rain');

  await walkTo(page, 620);
  await expect.poll(async () => (await state(page))?.weather?.target, POLL).toBe('storm');

  // The reveal: the lamps ahead go out, then the strike shows the figure, then it's gone.
  const strikes = (await state(page))?.lightning?.strikes ?? 0;
  await walkTo(page, 800);
  await expect.poll(async () => (await state(page))?.slice?.stage, POLL).toBe(4);
  await expect
    .poll(async () => (await state(page))?.lightning?.strikes ?? 0, POLL)
    .toBeGreaterThan(strikes);
  await expect.poll(async () => (await state(page))?.slice?.figure, POLL).toBe(false);
  expect(consoleErrors).toEqual([]);
});
