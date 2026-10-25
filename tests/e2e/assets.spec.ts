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
  // The viewer shows every model and texture set in the registry.
  const shown = await page.evaluate(() =>
    (window.__DS__?.assets.ids() ?? []).filter((id) => /^(mdl|tex)\//.test(id)),
  );
  expect(shown).toContain('mdl/oil-drum-01');
  expect(shown).toContain('tex/forest-floor-01');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().assets?.loaded), { timeout: 30_000 })
    .toEqual(shown);
  const assets = await page.evaluate(() => window.__DS__?.state().assets);
  expect(assets).toMatchObject({ loading: 0, refs: shown.length });
  expect(assets?.gpuBytes).toBeGreaterThan(0);
  // The viewer stands in front of the row: both exhibits are drawn.
  await page.screenshot({ path: test.info().outputPath('assets.png') });
  expect(consoleErrors).toEqual([]);
});

// The material balls (P3.5b): every TSL node of engine/render/tsl compiles and draws on both
// backends (a broken node graph fails the warm-up compile or logs an error).
test('compiles and draws every material ball', async ({ page, renderer, consoleErrors }) => {
  await openGame(page, renderer, 'level=materials');
  await startGame(page);
  const perf = await page.evaluate(() => window.__DS__?.perf());
  // Seven balls (one shadow-casting draw each, plus their shadow passes) on top of the yard.
  expect(perf?.triangles).toBeGreaterThan(7 * 4000);
  await page.screenshot({ path: test.info().outputPath('materials.png') });
  expect(consoleErrors).toEqual([]);
});
