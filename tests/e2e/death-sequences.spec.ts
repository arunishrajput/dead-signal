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

// Death sequences (P14.8, GDD §7.7): each killer's short first-person moment plays before the
// death screen (the camera turned, tipped and fallen, the screen closing in), and Try again loads
// the last save. In the greybox (light to load twice); state and DOM only.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type Hook = {
  save?: { save(slot: string): Promise<{ ok: boolean }> };
  kill?: (cause?: string) => void;
};
type Death = { active: boolean; cause: string | null; t: number; died: boolean };
const death = (page: Page) =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): { death: Death } }).state().death);
const camera = (page: Page) =>
  page.evaluate(
    () => window.__DS__?.state().camera as unknown as { position: number[]; rollDeg: number },
  );

test.beforeEach(async ({ renderer }) => {
  test.skip(renderer === 'webgpu', 'the sequences are camera state, not rendering');
});

for (const cause of ['pishach', 'nishi'] as const) {
  test(`the ${cause}'s sequence plays, then the death screen`, async ({
    page,
    renderer,
    consoleErrors,
  }) => {
    test.slow();
    await openGame(page, renderer, 'level=greybox');
    await startGame(page);
    await simulateOnlyOnCI(page);
    await expectPlayer(page, (p) => p.grounded, STATE_MS);
    const before = await camera(page);
    await page.evaluate((c) => (window.__DS__ as unknown as Hook).kill?.(c), cause);
    // Playing: not yet dead on the flow, the camera falling.
    expect((await death(page)).active).toBe(true);
    expect((await death(page)).cause).toBe(cause);
    expect(await flowState(page)).toBe('playing');
    await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('dead');
    const after = await camera(page);
    expect((after.position[1] ?? 0) < (before.position[1] ?? 0)).toBe(true);
    if (cause === 'pishach') expect(Math.abs(after.rollDeg)).toBeGreaterThan(30);
    await expect(page.getByTestId('dead-screen')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
}

test("the Chudail's sequence, then Try again loads the last save", async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 480_000 : 180_000);
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const saved = await page.evaluate(() => window.__DS__?.state().player?.feet);
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.save('slot-2')),
  ).toMatchObject({ ok: true });
  await page.evaluate(() => {
    const ds = window.__DS__;
    const f = ds?.state().player?.feet as [number, number, number];
    ds?.teleport([f[0] + 4, f[1] + 0.05, f[2]]);
  });
  await page.evaluate(() => (window.__DS__ as unknown as Hook).kill?.('chudail'));
  expect((await death(page)).cause).toBe('chudail');
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('dead');

  await page.getByRole('button', { name: /Try again/ }).click();
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: CI ? LOAD_TIMEOUT_MS : 120_000 });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 30_000 : 5_000 }).toBe('playing');
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const back = await page.evaluate(() => window.__DS__?.state().player?.feet);
  for (let i = 0; i < 3; i++) expect(back?.[i]).toBeCloseTo(saved?.[i] ?? Number.NaN, 0);
  expect((await death(page)).active).toBe(false);
  expect(consoleErrors).toEqual([]);
});
