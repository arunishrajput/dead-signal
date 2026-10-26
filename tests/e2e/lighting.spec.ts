import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, startGame, test } from './fixtures.ts';

// Time-of-day lighting (BUILD_PLAN P6.3): one key light follows the clock (the sun by day, the
// moon at night, by its phase), with cascaded shadows whose count follows the quality tier and
// whose cascades sit on whole shadow texels as the player moves (so shadows don't swim).

const CI = !!process.env.CI;
const CASCADES: Record<string, number> = { low: 1, medium: 2, high: 3, ultra: 4 };
const state = (page: Page) => page.evaluate(() => window.__DS__?.state());
/** Software GL on CI draws a frame every few seconds: no texel walk there, longer waits. */
const STEPS = CI ? 0 : 12;
const POLL = { timeout: CI ? 60_000 : 5_000 };

test('lights the world by the sun and the moon, with steady cascaded shadows', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // CI run 40269037235 ran out of 180 s at the jump to night (loading takes half of it there).
  if (CI) test.setTimeout(300_000);
  await openGame(page, renderer, 'level=world&time=12:00&weather=clear');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Noon: the sun, with the tier's cascades (built on the first frames drawn).
  const tier = await page.evaluate(() => window.__DS__?.quality.tier() ?? '');
  await expect
    .poll(async () => (await state(page))?.keyLight?.cascades, { timeout: 30_000 })
    .toBe(CASCADES[tier]);
  // Vegetation casts into the nearest cascades only (each would redraw every tree bucket).
  const VEGETATION: Record<string, boolean[]> = {
    low: [false],
    medium: [true, false],
    high: [true, true, false],
    ultra: [true, true, false, false],
  };
  await expect
    .poll(async () => (await state(page))?.keyLight?.vegetation, POLL)
    .toEqual(VEGETATION[tier]);
  const noon = await state(page);
  expect(noon?.atmosphere?.keyIsSun).toBe(true);
  expect(noon?.atmosphere?.sunElevationDeg).toBeGreaterThan(60);
  expect(noon?.keyLight?.intensity).toBeGreaterThan(2);
  expect(noon?.keyLight?.direction[1]).toBeGreaterThan(0.9);

  // Walk sideways in sub-texel steps: every cascade stays on whole texels each frame. It needs
  // drawn frames (the cascades move as they render), seconds each in CI's software renderer, so
  // it runs locally on both backends only.
  const errors = await page.evaluate(async (steps) => {
    const ds = window.__DS__;
    const feet = ds?.state().player?.feet;
    if (!ds || !feet) return null;
    const out: number[] = [];
    for (let i = 0; i < steps; i++) {
      const x = feet[0] + i * 0.037;
      ds.teleport([x, ds.terrain.heightAt(x, feet[2]), feet[2]], { yawDeg: 30 + i, pitchDeg: 0 });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push(...(ds.state().keyLight?.texelError ?? [Number.NaN]));
    }
    return out;
  }, STEPS);
  if (!CI) expect(errors?.length).toBeGreaterThan(0);
  for (const e of errors ?? []) expect(e).toBeLessThan(1e-3);

  // Night 3, 21:30: the waxing gibbous moon lights the scene, high in the south.
  await page.evaluate(() => window.__DS__?.time.set({ day: 3, hhmm: '21:30' }));
  await expect.poll(async () => (await state(page))?.atmosphere?.keyIsSun, POLL).toBe(false);
  const gibbous = await state(page);
  expect(gibbous?.time?.night).toBe(3);
  expect(gibbous?.atmosphere?.moonIllumination).toBeGreaterThan(0.85);
  expect(gibbous?.keyLight?.intensity).toBeGreaterThan(0.2);
  expect(gibbous?.keyLight?.direction[1]).toBeGreaterThan(0.5);

  // Night 4 is the new moon: no key light at all.
  await page.evaluate(() => window.__DS__?.time.set({ day: 4, hhmm: '21:30' }));
  // (The atmosphere follows the clock in lateUpdate: a frame after the jump.)
  await expect.poll(async () => (await state(page))?.atmosphere?.moonIllumination, POLL).toBe(0);
  const amavasya = await state(page);
  expect(amavasya?.time?.night).toBe(4);
  expect(amavasya?.keyLight?.intensity).toBe(0);
  expect(consoleErrors).toEqual([]);
});
