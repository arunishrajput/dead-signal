import type { Page } from '@playwright/test';
import { expect, flowState, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The endings framework (P15.9): each ending reached by debug skips (Night 5, then the ending as
// the final riddle would reach it): Night 5's dawn into the Epilogue, the ending's sequence, its
// card, the credits rolling from credits.json (the true ending's post-credits line after them),
// the title. And the real-midnight egg: a broadcast at 00:10 on the browser clock carries the
// Vetala's remark on the hour.

const CI = !!process.env.CI;
const STATE_MS = CI ? 120_000 : 45_000;

type Hook = {
  skipTo(id: string, beat?: string): void;
  ending: { reach(id: string): void };
  realClock(hhmm: string | null): void;
  broadcast: { start(night?: number): boolean };
};
type State = { chapter?: { started: string }; narrative?: { flags: Record<string, unknown> } };
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());

for (const ending of ['a', 'b', 'c', 'secret'] as const) {
  test(`ending ${ending}: the Epilogue, its card, the credits, the title`, async ({
    page,
    renderer,
    consoleErrors,
  }) => {
    test.setTimeout(CI ? 600_000 : 180_000);
    await openGame(page, renderer, 'nocreatures');
    await startGame(page);
    await simulateOnlyOnCI(page);
    await page.evaluate(() => (window.__DS__ as unknown as Hook).skipTo('n5', 'late'));
    await expect
      .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
      .toBe('n5');
    await page.evaluate((id) => (window.__DS__ as unknown as Hook).ending.reach(id), ending);
    // The dawn into the Epilogue, then the ending's sequence; at its end, the card.
    await expect
      .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
      .toBe('epilogue');
    const card = page.getByTestId('ending-card');
    // C's memorial reads the register for 54 s (P17.5): longer than a state wait.
    await expect(card).toBeVisible({ timeout: STATE_MS * 2 });
    await expect(card).toHaveAttribute('data-ending', ending);
    expect(await flowState(page)).toBe('ending');
    await card.getByRole('button').click();
    await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('credits');
    await expect(page.getByTestId('credits-screen')).toBeVisible();
    // Skip the roll; the true ending's line shows before the title.
    await page.keyboard.press('Escape');
    if (ending === 'c') {
      await expect(page.getByTestId('post-credits')).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('title');
    expect(consoleErrors).toEqual([]);
  });
}

test('the real-midnight egg: a broadcast at 00:10 on the browser clock', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker');
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.realClock('00:10');
    ds.skipTo('n1', 'held');
  });
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n1');
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).broadcast.start(1))).toBe(
    true,
  );
  await expect
    .poll(async () => (await state(page)).narrative?.flags['flag:story.real-midnight'], {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect(page.getByTestId('subtitles')).toContainText('very late where you are', {
    timeout: STATE_MS,
  });
  expect(consoleErrors).toEqual([]);
});
