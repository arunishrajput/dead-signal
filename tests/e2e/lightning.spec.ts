import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Lightning (BUILD_PLAN P7.6): the Director strikes on demand (the weather's own strikes held
// off), the flash flickers through its strokes, the thunder arrives by the speed of sound, a flash
// lights the scene from the strike's side (the key light, with its shadows), and photosensitivity
// mode turns a strike into one slow, dimmer swell.

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 5_000 };
const state = (page: Page) => page.evaluate(() => window.__DS__?.state());

/**
 * A strike now, then `ms` for it to play out; the brightest its flash gets. Read from the strike
 * itself (`current.peak`), not sampled each frame: CI's software frames step over the strokes'
 * short attacks (P8.8: a sampled 0.47 for a strike that peaks above 0.6).
 */
const strikePeak = (page: Page, distanceM: number, ms: number): Promise<number> =>
  page.evaluate(
    async ([d, t]) => {
      const ds = window.__DS__;
      if (!ds) return 0;
      ds.lightning.strike({ distanceM: d, bearingDeg: 90 });
      const peak = ds.state().lightning?.current.peak ?? 0;
      await new Promise((r) => setTimeout(r, t));
      return peak;
    },
    [distanceM, ms] as const,
  );

/** Mean brightness of the page (0–255), attached to the report. */
async function shoot(page: Page, name: string): Promise<number> {
  await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r));
  });
  const path = test.info().outputPath(`${name}.png`);
  const png = await page.screenshot({ path });
  await test.info().attach(name, { path, contentType: 'image/png' });
  const { channels } = await sharp(png).stats();
  const [r, g, b] = channels;
  return ((r?.mean ?? 0) + (g?.mean ?? 0) + (b?.mean ?? 0)) / 3;
}

test('strikes for the Director, thunders late, lights the storm, softens for photosensitivity', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba&time=22:30&weather=storm');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(() => {
    window.__DS__?.time.scale(0);
    window.__DS__?.lightning.suppress(true);
  });
  expect((await state(page))?.lightning?.suppressed).toBe(true);
  // The storm may have struck while the world loaded: drop those thunders (the farthest takes
  // 26 s of game time, minutes on CI's software GL).
  await page.evaluate(() => window.__DS__?.lightning.dropThunder());
  expect((await state(page))?.lightning?.pendingThunder).toBe(0);
  const before = (await state(page))?.lightning;

  // A strike 686 m east: its strokes flicker now, its thunder comes 2 s later.
  await page.evaluate(() => window.__DS__?.lightning.strike({ bearingDeg: 90, distanceM: 686 }));
  const struck = (await state(page))?.lightning;
  expect(struck?.strikes).toBe((before?.strikes ?? 0) + 1);
  expect(struck?.current.gentle).toBe(false);
  expect(struck?.current.strokes).toBeGreaterThanOrEqual(2);
  expect(struck?.thunders).toBe(before?.thunders);
  expect(struck?.pendingThunder).toBe(1);
  await expect
    .poll(async () => (await state(page))?.lightning?.thunders, POLL)
    .toBe((before?.thunders ?? 0) + 1);

  // Photosensitivity mode: one swell, far dimmer than a normal strike at the same distance.
  const normal = await strikePeak(page, 2500, 600);
  await page.evaluate(() =>
    window.__DS__?.settings.update({ accessibility: { photosensitivity: true } }),
  );
  const gentle = await strikePeak(page, 2500, 1200);
  const soft = (await state(page))?.lightning?.current;
  expect(soft?.gentle).toBe(true);
  expect(soft?.strokes).toBe(1);
  expect(normal).toBeGreaterThan(0.6);
  expect(gentle).toBeGreaterThan(0.1);
  expect(gentle).toBeLessThan(normal * 0.5);

  // The flash lights the scene from the strike's side: the key light turns east and burns.
  await page.evaluate(() => window.__DS__?.lightning.pin(1, 90));
  await expect
    .poll(async () => (await state(page))?.keyLight?.intensity ?? 0, POLL)
    .toBeGreaterThan(2);
  expect((await state(page))?.keyLight?.direction[0]).toBeGreaterThan(0.3);

  // Pixels (local: CI draws in software): the flash brightens the picture, the gentle one less.
  // On the highway past the junction's lamps (a failing one flickers), looking down the road.
  if (!CI) {
    await page.evaluate(() => {
      const ds = window.__DS__;
      ds?.post.toggle('grain', false);
      ds?.lightning.pin(null);
      ds?.teleport([-690, ds.terrain.heightAt(-690, -612), -612], { yawDeg: 200, pitchDeg: 2 });
    });
    await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
    const dark = await shoot(page, `storm-${renderer}`);
    await page.evaluate(() => window.__DS__?.lightning.pin(1, 255));
    const lit = await shoot(page, `flash-${renderer}`);
    await page.evaluate(() => window.__DS__?.lightning.pin(0.35, 255));
    const softLit = await shoot(page, `flash-gentle-${renderer}`);
    test.info().annotations.push({
      type: 'brightness',
      description: JSON.stringify({ dark, lit, softLit }),
    });
    expect(lit).toBeGreaterThan(dark * 1.5);
    expect(softLit).toBeGreaterThan(dark * 1.1);
    expect(softLit).toBeLessThan(lit * 0.85);
  }
  await page.evaluate(() => window.__DS__?.lightning.pin(null));
  await expect
    .poll(async () => (await state(page))?.keyLight?.intensity ?? 9, POLL)
    .toBeLessThan(0.5);
  expect(consoleErrors).toEqual([]);
});
