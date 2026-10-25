import { expect, openGame, startGame, test } from './fixtures.ts';

// The asset viewer (P3.4): a meshopt glb with KTX2 textures and a KTX2 texture set load through
// the asset system on both backends, the Basis transcoder included, with no errors.
test('loads and shows the built assets in the asset viewer', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=assets');
  await startGame(page);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().assets?.loaded), { timeout: 30_000 })
    .toEqual(['mdl/oil-drum-01', 'tex/forest-floor-01']);
  const assets = await page.evaluate(() => window.__DS__?.state().assets);
  expect(assets).toMatchObject({ loading: 0, refs: 2 });
  expect(assets?.gpuBytes).toBeGreaterThan(0);
  // The viewer stands in front of the row: both exhibits are drawn.
  await page.screenshot({ path: test.info().outputPath('assets.png') });
  expect(consoleErrors).toEqual([]);
});
