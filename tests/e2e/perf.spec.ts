import { expect, openGame, startGame, test } from './fixtures.ts';

// Sanity only: catches a stalled or broken frame loop, not budget regressions. CI renders WebGL
// on SwiftShader (no GPU), so the limits are loose; the PRD §6.1 budgets get a real perf route
// with fixed camera paths in P8. Measured after warm-up: load-time shader compiles (seconds on
// software GL, with other workers competing) aren't what this checks.
const MAX_MEAN_FRAME_MS = 250;
const MAX_P95_FRAME_MS = 500;
const MIN_SAMPLES = 20;

test('the frame loop runs and reports sane numbers through __DS__.perf()', async ({
  page,
  renderer,
}) => {
  await openGame(page, renderer);
  await startGame(page);
  const warmUpSamples = MIN_SAMPLES;
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.perf().samples ?? 0), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(warmUpSamples);
  await page.evaluate(() => window.__DS__?.perfReset());
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.perf().samples ?? 0), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(MIN_SAMPLES);
  const perf = await page.evaluate(() => window.__DS__?.perf());
  test.info().annotations.push({ type: 'perf', description: JSON.stringify(perf) });
  expect(perf?.fps).toBeGreaterThan(0);
  expect(perf?.frameMs).toBeLessThan(MAX_MEAN_FRAME_MS);
  expect(perf?.p95Ms).toBeLessThan(MAX_P95_FRAME_MS);
  expect(perf?.drawCalls).toBeGreaterThan(0);
  expect(perf?.triangles).toBeGreaterThan(0);
});
