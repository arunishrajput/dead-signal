import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The examine view (P11.5): the payal opens over the paused world, turned and zoomed by the UI's
// controls; looking into the band at its inscription for the dwell finds it: the flag is set, the
// panel says what's written, and reopening remembers it. Turning by keys moves the view. State and
// DOM only, so it runs on CI's software GL too.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type ExamineState = {
  item: string | null;
  loaded: boolean;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  found: string[];
};
type Hook = {
  inventory?: { add(id: string, n?: number): number };
  overlay?: { open(id: string, subject?: string | null): void; close(): void };
  examine?: { set(yawDeg: number, pitchDeg: number, zoom: number): void };
};

const examine = (page: Page): Promise<ExamineState | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { examine?: ExamineState } | undefined)?.examine,
  );

test('examine the payal: turn, zoom, find the inscription', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);

  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.inventory?.add('item:payal');
    ds.overlay?.open('examine', 'item:payal');
  });
  await expect.poll(async () => (await examine(page))?.loaded, { timeout: STATE_MS }).toBe(true);
  await expect(page.getByTestId('examine')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Payal' })).toBeVisible();
  // The world waits underneath.
  const t0 = await page.evaluate(() => window.__DS__?.state().time?.minutes);
  expect((await examine(page))?.found).toEqual([]);

  // The arrow keys turn it.
  const before = await examine(page);
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await examine(page))?.yawDeg, { timeout: STATE_MS })
    .toBeGreaterThan((before?.yawDeg ?? 0) + 5);

  // Facing into the band, zoomed in: found after the dwell.
  await page.evaluate(() => (window.__DS__ as unknown as Hook).examine?.set(0, 23, 3));
  await expect
    .poll(async () => (await examine(page))?.found, { timeout: STATE_MS })
    .toEqual(['inscription']);
  await expect(page.getByTestId('examine-found')).toContainText('मुन्नी');
  expect(await page.evaluate(() => window.__DS__?.state().time?.minutes)).toBe(t0);

  // Put back and opened again: it remembers (the flag is set).
  await page.getByRole('button', { name: 'Put it back' }).click();
  await expect(page.getByTestId('examine')).toHaveCount(0);
  await page.evaluate(() =>
    (window.__DS__ as unknown as Hook).overlay?.open('examine', 'item:payal'),
  );
  await expect
    .poll(async () => (await examine(page))?.found, { timeout: STATE_MS })
    .toEqual(['inscription']);
  expect(consoleErrors).toEqual([]);
});
