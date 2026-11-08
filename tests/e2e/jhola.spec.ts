import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The jhola (P11.4): the dhaba's two torch cells picked up and the torch run down, a real Tab
// opens the jhola over the paused world, the cells' pocket says "2" with its rendered picture,
// clicking it and Use loads one into the torch (one left, the torch full again), the clock stands
// still while it's open, and Tab closes it. State and DOM; the icon's picture is checked locally
// only (CI draws with software GL, where the icons may not be drawn in time).

const CI = !!process.env.CI;
/** Teleports, pickups and colliders take a while on software GL (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const CELLS = 'poi:dhaba/item:cells';

type Hook = {
  interaction?: { use(id: string): boolean };
  flashlight?: { setCharge(charge: number): void };
};
type InventoryState = { slots: (string | null)[] };
type OverlayState = { open: string | null };

const inventory = (page: Page): Promise<InventoryState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { inventory?: InventoryState } | undefined)?.inventory,
  );
const overlay = (page: Page): Promise<string | null | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { overlay?: OverlayState } | undefined)?.overlay?.open,
  );

test('the jhola: open with Tab, a cell into the torch, the world waits, Tab closes', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);

  // The two cells on the dhaba's counter (registered once the hall's interior is in).
  await expect
    .poll(
      () => page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id), CELLS),
      { timeout: STATE_MS },
    )
    .toBe(true);
  await expect
    .poll(async () => (await inventory(page))?.slots, { timeout: STATE_MS })
    .toContain('item:cell×2');
  await page.evaluate(() => (window.__DS__ as unknown as Hook).flashlight?.setCharge(0.2));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().flashlight?.charge), {
      timeout: STATE_MS,
    })
    .toBeLessThan(0.25);

  // A real Tab (the `inventory` action) opens it.
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('jhola')).toBeVisible({ timeout: STATE_MS });
  expect(await overlay(page)).toBe('jhola');
  const cells = page.getByRole('option', { name: 'Torch cell, 2' });
  await expect(cells).toBeVisible();
  await expect(cells).toContainText('2');
  await expect(page.getByRole('option', { name: 'Torch, in hand' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Transistor radio, in hand' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Empty' })).toHaveCount(7);
  if (!CI) {
    // Each item drawn once to a picture (game/items/ItemIcons.tsx).
    await expect(cells.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,./, {
      timeout: STATE_MS,
    });
  }

  // The world waits underneath: frames go by, the clock doesn't.
  const before = await page.evaluate(() => ({
    minutes: window.__DS__?.state().time?.minutes,
    frame: window.__DS__?.state().sim?.frame ?? 0,
  }));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().sim?.frame ?? 0), {
      timeout: STATE_MS,
    })
    .toBeGreaterThan(before.frame + 60);
  expect(await page.evaluate(() => window.__DS__?.state().time?.minutes)).toBe(before.minutes);
  expect(await page.evaluate(() => window.__DS__?.state().sim?.paused)).toBe(true);

  // Chosen with the mouse and used: one cell left, the torch full again.
  await cells.click();
  await expect(cells).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /Torch cell/ })).toBeVisible();
  await page.getByRole('button', { name: 'Use' }).click();
  await expect
    .poll(async () => (await inventory(page))?.slots, { timeout: STATE_MS })
    .toContain('item:cell×1');
  await expect(page.getByRole('option', { name: 'Torch cell, 1' })).toBeVisible();
  await expect(page.getByTestId('jhola-message')).toHaveText('A fresh cell in the torch.');
  expect(await page.evaluate(() => window.__DS__?.state().flashlight?.charge)).toBeGreaterThan(
    0.95,
  );

  // Tab closes it.
  await page.keyboard.press('Tab');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBe(null);
  await expect(page.getByTestId('jhola')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
