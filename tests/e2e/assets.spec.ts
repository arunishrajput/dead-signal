import { expect, openGame, startGame, test } from './fixtures.ts';

// The asset viewer (P3.4): a meshopt glb with KTX2 textures and a KTX2 texture set load through
// the asset system on both backends, the Basis transcoder included, with no errors.
test('loads and shows the built assets in the asset viewer', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // P8.8: 48–60 s of CI's 60 s since the post stack grew (every software-GL frame draws it, and
  // the warm-up compiles every exhibit, then waits for smooth frames).
  // Software GL on CI: the warm-up compiles all 15 exhibits, then the jhola's icons draw.
  if (process.env.CI) test.setTimeout(300_000);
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
  // The jhola's icons (P11.4) hold a prop's model while each is drawn, just after loading: one
  // at a time over frames, so on CI's software GL (about a frame a second) they take minutes.
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window.__DS__?.state() as { icons?: { done: boolean } } | undefined)?.icons?.done,
        ),
      { timeout: process.env.CI ? 180_000 : 30_000 },
    )
    .toBe(true);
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
  test.slow(!!process.env.CI, '45–60 s on CI’s software GL: past 60 s on a slow runner (P9 close)');
  await openGame(page, renderer, 'level=materials');
  await startGame(page);
  // Seven balls (one shadow-casting draw each, plus their shadow passes) on top of the yard; the
  // frame window can still hold frames from before they all drew (slow frames on CI).
  await expect
    .poll(async () => (await page.evaluate(() => window.__DS__?.perf()))?.triangles, {
      timeout: process.env.CI ? 60_000 : 10_000,
    })
    .toBeGreaterThan(7 * 4000);
  await page.screenshot({ path: test.info().outputPath('materials.png') });
  expect(consoleErrors).toEqual([]);
});

// The viewer's controls (P3.8): a night HDRI as environment and background, and the debug
// turntable camera, which must leave the player where it is.
test('lights the yard with an HDRI and orbits an exhibit', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // 59 s of the 60 s limit on CI in P4.7's run, over it in P4.9's.
  test.slow(!!process.env.CI, 'software GL; the HDRI environment and the orbit draw slowly');
  await openGame(page, renderer, 'level=assets');
  await startGame(page);
  const hdri = await page.evaluate(() => window.__DS__?.viewer.environments()[0]);
  expect(hdri).toMatch(/^hdri\//);
  const feet = await page.evaluate(() => window.__DS__?.state().player?.feet);
  await page.evaluate((id) => {
    const viewer = window.__DS__?.viewer;
    viewer?.environment(id ?? null);
    viewer?.focus('mdl/oil-drum-01');
    viewer?.orbit(true);
  }, hdri);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          window.__DS__?.state().assets?.loaded.some((id) => id.startsWith('hdri/')),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  expect(await page.evaluate(() => window.__DS__?.state().viewer)).toEqual({
    focus: 'mdl/oil-drum-01',
    environment: hdri,
    orbit: true,
  });
  await page.screenshot({ path: test.info().outputPath('viewer.png') });
  await page.evaluate(() => window.__DS__?.viewer.orbit(false));
  const after = await page.evaluate(() => window.__DS__?.state().player?.feet);
  // The player stays put (within float noise; toEqual tells 0 from -0).
  expect(Math.hypot(...(after ?? [9, 9, 9]).map((v, i) => v - (feet?.[i] ?? 0)))).toBeLessThan(
    0.01,
  );
  expect(consoleErrors).toEqual([]);
});
