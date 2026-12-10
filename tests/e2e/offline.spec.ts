import { expect, flowState, openGame, startGame, test } from './fixtures';

// P19.4: the offline cache. Every other spec blocks service workers (playwright.config.ts).
test.use({ serviceWorkers: 'allow' });

const cacheCounts = (page: import('@playwright/test').Page) =>
  page.evaluate(async () => {
    const counts: Record<string, number> = {};
    for (const name of await caches.keys()) {
      counts[name.startsWith('ds-shell-') ? 'shell' : name] = (
        await (await caches.open(name)).keys()
      ).length;
    }
    return counts;
  });

test('after a session the game starts and plays again with no network', async ({
  page,
  context,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'the cache does not depend on the renderer');
  test.setTimeout(240_000);

  // A first visit loads with no worker; once play begins it's registered, takes the page over,
  // caches the shell and then every asset in its manifest, not only what the Prologue fetched.
  await openGame(page, renderer);
  await startGame(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 60_000,
  });
  await expect(page.getByTestId('update-notice')).toHaveCount(0);
  const manifest = await page.evaluate(async () => {
    const source = await (await fetch('./sw.js')).text();
    const json = source.slice('const MANIFEST = '.length, source.indexOf(';\n'));
    return JSON.parse(json) as { shell: string[]; assets: string[] };
  });
  await expect
    .poll(async () => (await cacheCounts(page))['ds-assets'], { timeout: 120_000 })
    .toBe(manifest.assets.length);
  const online = await cacheCounts(page);
  test.info().annotations.push({ type: 'caches', description: JSON.stringify(online) });
  expect(online.shell).toBe(manifest.shell.length);

  await context.setOffline(true);
  await page.reload();
  // Really offline (a probe request would log its own failure as a console error).
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await startGame(page);
  expect(await flowState(page)).toBe('playing');
  expect(consoleErrors).toEqual([]);
});
