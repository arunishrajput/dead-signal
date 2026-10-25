import { expect, openGame, startGame, test } from './fixtures.ts';

test('boots, renders on the requested backend, and logs no errors', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  expect(await page.evaluate(() => window.__DS__?.ready)).toBe(true);
  await expect(page.locator('canvas')).toBeVisible();
  expect(await page.evaluate(() => window.__DS__?.renderer().backend)).toBe(renderer);
  expect(consoleErrors).toEqual([]);
});
