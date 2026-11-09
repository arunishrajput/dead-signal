import type { Page } from '@playwright/test';
import { expect, flowState, LOAD_TIMEOUT_MS, openGame, startGame, test } from './fixtures.ts';

// The pause (P12.7, GDD §11): static over the frozen frame and the radio's dial, unlit: Resume,
// Settings (and back), Load (Esc returns to the dial, the game stays paused; a slot loads a new
// session), Quit to title (asked first). The greybox: nothing here depends on the world.

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 10_000 };

type Hook = { save?: { save(slot: string): Promise<{ ok: boolean }> } };

const tuned = (page: Page): Promise<string | null> =>
  page
    .getByTestId('pause-screen')
    .getByTestId('dial-menu')
    .locator('[aria-current="true"]')
    .getAttribute('data-station', { timeout: 5_000 });

test('the pause dial: settings and back, load, quit asked first', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(!!process.env.CI, 'a game loads twice; CI draws in software');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.save('slot-1')),
  ).toMatchObject({ ok: true });

  await page.keyboard.press('Escape');
  const pause = page.getByTestId('pause-screen');
  await expect(pause).toBeVisible();
  await expect(pause.locator('canvas')).toBeVisible();
  expect(await flowState(page)).toBe('paused');
  expect(await tuned(page)).toBe('resume');

  // Settings, by the keyboard, and back to the pause.
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => tuned(page)).toBe('settings');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect.poll(() => flowState(page), POLL).toBe('paused');

  // Load: the slot list; Esc goes back to the dial and the game stays paused.
  await page.getByRole('button', { name: /Load/ }).click();
  const slots = page.getByTestId('slot-list');
  await expect(slots.locator('[data-slot="slot-1"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(slots).toBeHidden();
  await expect(pause.getByTestId('dial-menu')).toBeVisible();
  expect(await flowState(page)).toBe('paused');

  // Quit is asked first; Stay keeps the pause.
  await page.getByRole('button', { name: /Quit to title/ }).click();
  await expect(pause.getByRole('alertdialog')).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Stay' })).toBeFocused();
  await pause.getByRole('button', { name: 'Stay' }).click();
  expect(await flowState(page)).toBe('paused');

  // Load slot 1 from the pause: a new session.
  await page.getByRole('button', { name: /Load/ }).click();
  await slots.locator('[data-slot="slot-1"]').click();
  expect(await flowState(page)).toBe('loading');
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), POLL).toBe('playing');

  // Quit for real: the title.
  await page.keyboard.press('Escape');
  await expect(pause).toBeVisible();
  await page.getByRole('button', { name: /Quit to title/ }).click();
  await pause.getByRole('button', { name: 'Quit', exact: true }).click();
  await expect.poll(() => flowState(page), POLL).toBe('title');
  await expect(page.getByTestId('title-screen')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('Resume from the dial, and Esc resumes too', async ({ page, renderer, consoleErrors }) => {
  test.slow(!!process.env.CI, 'CI draws in software');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-screen')).toBeVisible();
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect.poll(() => flowState(page), POLL).toBe('playing');
  // Resume asks for pointer lock again: an Esc while that is pending only cancels it.
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-screen')).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect.poll(() => flowState(page), POLL).toBe('playing');
  expect(consoleErrors).toEqual([]);
});
