import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, expectPlayer, openGame, startGame, test } from './fixtures.ts';

// The time-of-day screenshot matrix (BUILD_PLAN P6.8): the same view over the valley from the
// relay ridge at six times on Night 3 (the gibbous moon) and at midnight on Night 4 (the new
// moon), attached to the report for each renderer. Brightness follows the sun and the moon:
// noon is brightest, the evening dims through dusk, and the new-moon midnight is the darkest.

const CI = !!process.env.CI;
const TIMES = ['06:00', '12:00', '18:30', '20:00', '00:00', '03:00'] as const;

/** Mean brightness of the page (0–255): a screenshot through sharp's channel stats. */
async function shoot(page: Page, name: string): Promise<number> {
  const path = test.info().outputPath(`${name.replace(':', '')}.png`);
  const png = await page.screenshot({ path });
  await test.info().attach(name, { path, contentType: 'image/png' });
  const { channels } = await sharp(png).stats();
  const [r, g, b] = channels;
  return ((r?.mean ?? 0) + (g?.mean ?? 0) + (b?.mean ?? 0)) / 3;
}

test('lights the valley through the day and the nights', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // Seven views, a few frames each, after loading the world.
  test.setTimeout(CI ? 360_000 : 120_000);
  await openGame(page, renderer, 'level=world&spawn=relay-station&time=12:00');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);

  const look = async (night: number, hhmm: string): Promise<void> => {
    await page.evaluate(
      ([n, t]) => {
        const ds = window.__DS__;
        if (!ds) return;
        ds.time.scale(0);
        ds.time.night(n, t);
        const feet = ds.state().player?.feet;
        if (feet) ds.teleport([feet[0], feet[1], feet[2]], { yawDeg: 10, pitchDeg: 8 });
      },
      [night, hhmm] as const,
    );
    // The atmosphere follows the clock in lateUpdate (no easing): a few drawn frames settle the
    // view. CI's software renderer draws one every few seconds.
    await expect
      .poll(async () => (await page.evaluate(() => window.__DS__?.state().time?.hhmm)) === hhmm, {
        timeout: CI ? 60_000 : 5_000,
      })
      .toBe(true);
    await page.evaluate(
      async (n) => {
        for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
      },
      CI ? 3 : 30,
    );
  };

  const brightness: Record<string, number> = {};
  for (const hhmm of TIMES) {
    await look(3, hhmm);
    brightness[hhmm] = await shoot(page, `night3-${hhmm}-${renderer}`);
  }
  await look(4, '00:00');
  const newMoon = await shoot(page, `night4-00:00-${renderer}`);
  test.info().annotations.push({ type: 'brightness', description: JSON.stringify(brightness) });

  const at = (t: (typeof TIMES)[number]): number => brightness[t] ?? 0;
  expect(at('12:00')).toBeGreaterThan(at('18:30'));
  expect(at('18:30')).toBeGreaterThan(at('20:00'));
  expect(at('20:00')).toBeGreaterThan(at('03:00'));
  expect(at('06:00')).toBeGreaterThan(at('03:00'));
  expect(at('00:00')).toBeGreaterThan(newMoon);
  // The new moon is near-black (a few levels of skyglow and stars).
  expect(newMoon).toBeLessThan(25);
  expect(consoleErrors).toEqual([]);
});
