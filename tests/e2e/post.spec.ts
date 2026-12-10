import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The post stack (BUILD_PLAN P8.1–P8.3) on the greybox (the pipeline is the same everywhere): the
// effects each tier runs (PRD §6.1), the post passes counted apart from the scene's draw calls,
// and the screen following the placeholder fear (the heart rate, GDD §7.8) and radio static.
// State only: CI draws in software and pins Low.

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 10_000 };
const screenFx = (page: Page) => page.evaluate(() => window.__DS__?.state().screenFx);

const EXPECTED: Record<string, string[]> = {
  low: ['volumetric', 'grade', 'lens', 'grain', 'vignette'],
  medium: ['volumetric', 'bloom', 'grade', 'aa', 'lens', 'grain', 'vignette'],
  high: ['ao', 'volumetric', 'bloom', 'grade', 'aa', 'lens', 'grain', 'vignette'],
  ultra: ['ao', 'volumetric', 'bloom', 'traa', 'grade', 'lens', 'grain', 'vignette'],
};

test('runs the tier’s effects and follows the fear and the static', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  const tier = await page.evaluate(() => window.__DS__?.quality.tier());
  // P8.7: Ultra on WebGL takes SMAA ('aa') in place of TRAA.
  const expected =
    tier === 'ultra' && renderer === 'webgl'
      ? (EXPECTED.ultra ?? []).map((id) => (id === 'traa' ? 'aa' : id))
      : EXPECTED[tier ?? ''];
  const active = await page.evaluate(() => window.__DS__?.post.active());
  expect([...(active ?? [])].sort()).toEqual([...(expected ?? [])].sort());
  if (!CI) {
    // Drawing: the post quads are counted apart from the scene pass's draws.
    await expect
      .poll(async () => (await page.evaluate(() => window.__DS__?.perf()))?.postDrawCalls, POLL)
      .toBeGreaterThan(1);
  }
  await simulateOnlyOnCI(page);

  // At rest: 60 BPM, nothing on the screen. The greybox is dark with the torch off, so the heart
  // has begun its slow climb by now (P18.3: once play starts without a stall it reads ~60.03
  // BPM, fear ~0.0002): rest is "nowhere near the fear look", not exactly zero.
  const rest = await screenFx(page);
  expect(rest).toMatchObject({ static: 0, other: 0 });
  expect(rest?.fear).toBeLessThan(0.01);
  expect(rest?.bpm).toBeLessThan(61);

  // Full fear eases in (not a jump) to 180 BPM, the heartbeat pulsing.
  // The fear system drives the screen's fear (P14.1): pin the heart at its max.
  await page.evaluate(() => window.__DS__?.fear.pin(180));
  await expect.poll(async () => (await screenFx(page))?.bpm, POLL).toBeGreaterThan(100);
  const rising = await screenFx(page);
  expect(rising?.fear).toBeLessThan(1);
  await expect.poll(async () => (await screenFx(page))?.bpm, POLL).toBeGreaterThan(175);

  // Radio static on any tier, then calm again.
  await page.evaluate(() => {
    window.__DS__?.fear.pin(60);
    window.__DS__?.screenFx.set({ static: 1 });
  });
  await expect.poll(async () => (await screenFx(page))?.static, POLL).toBeGreaterThan(0.99);
  await page.evaluate(() => window.__DS__?.screenFx.set({ static: 0 }));
  await expect.poll(async () => (await screenFx(page))?.static, POLL).toBeLessThan(0.01);
  expect(consoleErrors).toEqual([]);
});
