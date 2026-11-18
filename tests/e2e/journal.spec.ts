import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Vikram's diary (P15.1): a new game opens Night 1's midnight objective; the broadcast's flag
// finishes it and opens the riddle; a note and a tale land on their pages; a real J opens the
// diary over the paused world, the arrows turn its pages, and J closes it. State and DOM.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type Narrative = { objectives: Record<string, string>; notes: string[] };
type Hook = {
  narrative: { setFlag(key: string, value?: boolean): void; note(id: string): void };
  inventory: { addTale(id: string): void };
};

const narrative = (page: Page): Promise<Narrative | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { narrative?: Narrative } | undefined)?.narrative,
  );
const overlay = (page: Page): Promise<string | null | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { overlay?: { open: string | null } } | undefined)
        ?.overlay?.open,
  );

test('the diary: objectives follow the flags, J opens it over the paused world', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // A debug start (P16.1): Night 1's dusk at the dhaba, as a new game began before the Prologue.
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);

  await expect
    .poll(async () => (await narrative(page))?.objectives, { timeout: STATE_MS })
    .toEqual({ 'objective:n1.reach-relay': 'active', 'objective:n1.midnight': 'active' });
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.narrative.setFlag('flag:n1.broadcast-done');
    ds.narrative.note('note:n1.gate-chained');
    ds.inventory.addTale('tale:03');
  });
  await expect
    .poll(async () => (await narrative(page))?.objectives, { timeout: STATE_MS })
    .toMatchObject({
      'objective:n1.midnight': 'done',
      'objective:n1.riddle': 'active',
      'objective:story.tales': 'active',
    });
  expect((await narrative(page))?.notes).toEqual(['note:n1.gate-chained']);

  await page.keyboard.press('KeyJ');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBe('journal');
  const diary = page.getByTestId('journal');
  await expect(diary).toBeVisible();
  await expect(diary.locator('[data-objective="objective:n1.riddle"]')).toBeVisible();
  await expect(diary.locator('[data-objective="objective:n1.midnight"]')).toHaveAttribute(
    'data-done',
  );
  // The world waits while it's open.
  const t0 = await page.evaluate(() => window.__DS__?.state().time?.minutes);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__DS__?.state().time?.minutes)).toBe(t0);

  await page.keyboard.press('ArrowRight');
  await expect(diary.locator('[data-page="tales"]')).toBeVisible();
  await expect(diary.getByTestId('tales-count')).toHaveText('1 of 25');
  await page.keyboard.press('ArrowRight');
  await expect(diary.locator('[data-note="note:n1.gate-chained"]')).toBeVisible();

  await page.keyboard.press('KeyJ');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBeNull();
  expect(consoleErrors).toEqual([]);
});
