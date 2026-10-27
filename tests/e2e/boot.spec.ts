import { expect, flowState, openGame, startGame, test } from './fixtures.ts';

test('boot shows the content warning, then loads, plays, pauses and resumes', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(!!process.env.CI, 'draws in software on CI: ~60 s since P9 added audio to every load');
  await openGame(page, renderer, 'level=greybox');
  const boot = page.getByTestId('boot-screen');
  await expect(boot).toBeVisible();
  await expect(boot).toContainText('photosensitive epilepsy');
  expect(await flowState(page)).toBe('boot');

  await startGame(page);
  expect(await page.evaluate(() => window.__DS__?.state().sim?.paused)).toBe(false);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-screen')).toBeVisible();
  expect(await flowState(page)).toBe('paused');
  const frozenAt = await page.evaluate(() => window.__DS__?.state().sim?.elapsedS);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__DS__?.state().sim?.elapsedS)).toBe(frozenAt);

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(() => flowState(page)).toBe('playing');
  await expect(page.getByTestId('pause-screen')).toBeHidden();
  expect(consoleErrors).toEqual([]);
});

for (const kind of ['render', 'system', 'async'] as const) {
  test(`a ${kind} crash shows the fatal screen with the log tail`, async ({ page, renderer }) => {
    await openGame(page, renderer, 'level=greybox');
    await startGame(page);
    await page.evaluate((k) => window.__DS__?.crash(k), kind);
    const fatal = page.getByTestId('fatal-screen');
    await expect(fatal).toBeVisible();
    await expect(fatal).toContainText(`debug crash (${kind})`);
    await expect(fatal).toContainText('[flow]'); // the log tail is attached
    await expect(page.getByRole('button', { name: 'Reload' })).toBeFocused();
  });
}
