import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, expectPlayer, openGame, startGame, test } from './fixtures.ts';

// The weather screenshot matrix (BUILD_PLAN P7.8): one view down the highway at the dhaba
// junction (the sodium lamps, the forest beyond) at 22:30 on Night 3 (the gibbous moon), the
// torch on, in a clear night, a storm (its own lightning held off), a fog bank, and the storm in
// a lightning flash: attached to the report for each renderer, with each frame's brightness.
// The moonlit clear night is brighter than the storm, and the flash brightest of all. Local only,
// like the time-of-day matrix: CI's software renderer takes minutes over a frame of the world.

const CI = !!process.env.CI;
const STATES = ['clear', 'storm', 'fog-bank'] as const;

/** Mean brightness of the page (0–255): a screenshot through sharp's channel stats. */
async function shoot(page: Page, name: string): Promise<number> {
  await page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => requestAnimationFrame(r));
  });
  const path = test.info().outputPath(`${name}.png`);
  const png = await page.screenshot({ path });
  await test.info().attach(name, { path, contentType: 'image/png' });
  const { channels } = await sharp(png).stats();
  const [r, g, b] = channels;
  return ((r?.mean ?? 0) + (g?.mean ?? 0) + (b?.mean ?? 0)) / 3;
}

test('shows the junction in a clear night, a storm, a fog bank and a lightning flash', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(CI, 'pixels of the open world: minutes a frame in software GL; run it locally');
  test.setTimeout(120_000);
  await openGame(page, renderer, 'level=world&spawn=dhaba&weather=clear');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.time.night(3, '22:30');
    ds.time.scale(0);
    ds.lightning.suppress(true);
    ds.post.toggle('grain', false);
    ds.teleport([-784, ds.terrain.heightAt(-784, -689), -689], { yawDeg: 75, pitchDeg: 2 });
    ds.input.press('flashlight');
  });
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  // The jump to Night 3 starts its chapter: its card fades out before the shots (P16: a new game
  // starts in the Prologue, so the jump is a chapter change).
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window.__DS__?.state() as { chapter?: { card: unknown } } | undefined)?.chapter
              ?.card ?? null,
        ),
      { timeout: 30_000 },
    )
    .toBeNull();

  const brightness: Record<string, number> = {};
  for (const id of STATES) {
    await page.evaluate((w) => window.__DS__?.setWeather(w), id);
    // The weather settles at once; the wet surfaces follow it (`setWeather` sets the wetness).
    brightness[id] = await shoot(page, `${id}-${renderer}`);
  }
  await page.evaluate(() => {
    window.__DS__?.setWeather('storm');
    window.__DS__?.lightning.pin(1, 255);
  });
  brightness.flash = await shoot(page, `storm-flash-${renderer}`);
  await page.evaluate(() => window.__DS__?.lightning.pin(null));
  test.info().annotations.push({ type: 'brightness', description: JSON.stringify(brightness) });

  const at = (k: string): number => brightness[k] ?? 0;
  expect(at('clear')).toBeGreaterThan(at('storm'));
  expect(at('flash')).toBeGreaterThan(at('clear'));
  expect(at('fog-bank')).not.toBeCloseTo(at('storm'), 0);
  expect(consoleErrors).toEqual([]);
});
