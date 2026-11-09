import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  openGame,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// Death and reload (P12.7): saved at one spot, the player walks on and dies (`__DS__.kill`); the
// screen fades to black and offers Try again, which reloads the last save: the player is back
// where they saved. State and DOM only (CI draws in software).

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type Hook = {
  save?: { save(slot: string): Promise<{ ok: boolean }> };
  kill?: (cause?: string) => void;
};

const feet = (page: Page) => page.evaluate(() => window.__DS__?.state().player?.feet);

test('dying fades to black, and Try again reloads the last save', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // Two loads of the open world: on CI each takes minutes in software (test.slow's 3 min ran out).
  test.setTimeout(CI ? 480_000 : 180_000);
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const saved = await feet(page);
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.save('slot-3')),
  ).toMatchObject({ ok: true });

  // Walk on (a teleport along the road), then die.
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) return;
    const y = ds.level.castDown(-830, -730)?.y ?? 0;
    ds.teleport([-830, y + 0.05, -730]);
  });
  await expectPlayer(page, (p) => p.grounded && Math.abs(p.feet[0] + 830) < 1, STATE_MS);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).kill?.());
  await expect.poll(() => flowState(page)).toBe('dead');
  const dead = page.getByTestId('dead-screen');
  await expect(dead).toBeVisible();
  // The world stands still behind it.
  expect(await page.evaluate(() => window.__DS__?.state().sim?.paused)).toBe(true);

  await page.getByRole('button', { name: /Try again/ }).click();
  expect(await flowState(page)).toBe('loading');
  const begin = page.getByRole('button', { name: /Click to begin/ });
  // A retry rebuilds the whole scene in the page (renderer, programs): on WebGL locally it varies
  // round a first load's ~25 s, with outliers near 60 s (P12.7).
  await begin.waitFor({ timeout: CI ? LOAD_TIMEOUT_MS : 120_000 });
  await expect(page.getByTestId('loading-tip')).toHaveCount(0);
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 30_000 : 5_000 }).toBe('playing');
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const back = await feet(page);
  for (let i = 0; i < 3; i++) expect(back?.[i]).toBeCloseTo(saved?.[i] ?? Number.NaN, 0);
  expect(consoleErrors).toEqual([]);
});
