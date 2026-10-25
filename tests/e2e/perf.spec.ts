import { expect, openGame, startGame, test } from './fixtures.ts';

// Sanity only: catches a stalled or broken frame loop, not budget regressions. The PRD §6.1
// budgets get a real perf route with fixed camera paths in P8. Measured after warm-up: load-time
// shader compiles (seconds on software GL, with other workers competing) aren't what this checks.
// CI renders WebGL on SwiftShader (no GPU, 2 vCPUs): about 2 FPS even on Low, so its limits only
// tell a slow loop from a stalled one.
const CI = !!process.env.CI;
const MAX_MEAN_FRAME_MS = CI ? 1500 : 250;
const MAX_P95_FRAME_MS = CI ? 3000 : 500;
const MIN_SAMPLES = 20;
const SAMPLE_TIMEOUT_MS = CI ? 40_000 : 15_000;

test('the frame loop runs and reports sane numbers through __DS__.perf()', async ({
  page,
  renderer,
}) => {
  test.slow(CI, 'software GL draws a frame every ~0.5 s');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  const warmUpSamples = MIN_SAMPLES;
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.perf().samples ?? 0), {
      timeout: SAMPLE_TIMEOUT_MS,
    })
    .toBeGreaterThanOrEqual(warmUpSamples);
  await page.evaluate(() => window.__DS__?.perfReset());
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.perf().samples ?? 0), {
      timeout: SAMPLE_TIMEOUT_MS,
    })
    .toBeGreaterThanOrEqual(MIN_SAMPLES);
  const perf = await page.evaluate(() => window.__DS__?.perf());
  test.info().annotations.push({ type: 'perf', description: JSON.stringify(perf) });
  expect(perf?.fps).toBeGreaterThan(0);
  expect(perf?.frameMs).toBeLessThan(MAX_MEAN_FRAME_MS);
  expect(perf?.p95Ms).toBeLessThan(MAX_P95_FRAME_MS);
  expect(perf?.drawCalls).toBeGreaterThan(0);
  expect(perf?.triangles).toBeGreaterThan(0);
});
