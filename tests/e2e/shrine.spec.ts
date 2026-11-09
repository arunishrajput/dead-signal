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

// A Deep Sthaan (P12.4): its diya lit, the shrine's slot list over a paused world, a slot chosen,
// "Saved"; then a new page, the title's Continue, and the player is back at the shrine, its lamp
// still lit. State and DOM only (CI draws in software).

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const SHRINE = 'poi:sthaan-highway';
const DIYA = `${SHRINE}/interactable:diya`;

type Summary = {
  slot: string;
  status: string;
  meta?: Record<string, unknown>;
  thumbnail?: string;
};
type Hook = {
  interaction?: { focus(): string | null; use(id: string): boolean };
  save?: { list(): Promise<Summary[]> };
};

const lit = (page: Page) =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { worldDeltas?: { lit: string[] } } | undefined)
        ?.worldDeltas?.lit,
  );

test('light a Deep Sthaan’s diya, save to a slot, and Continue there after a reload', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // Two loads of the open world: on CI each takes minutes in software.
  test.setTimeout(CI ? 480_000 : 180_000);
  // The dhaba's spawn, then a teleport to the shrine once CI has stopped drawing: Click to begin
  // waits for a drawn frame, and a forest view takes minutes in software (CI notes).
  await openGame(page, renderer, 'level=world&time=22:00');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  // Its spawn marker stands before the shrine's mouth: facing it and looking down, the diya takes
  // focus (in reach) once the shrine is built, then the interaction uses it.
  await page.evaluate(() =>
    window.__DS__?.teleport('sthaan-highway', { yawDeg: 150, pitchDeg: -32 }),
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => {
    const ds = window.__DS__;
    const feet = ds?.state().player?.feet;
    if (ds && feet) ds.teleport([feet[0], feet[1] + 0.02, feet[2]], { yawDeg: 150, pitchDeg: -32 });
  });
  await expect
    .poll(() => page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus()), {
      timeout: STATE_MS,
    })
    .toBe(DIYA);
  expect(
    await page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id), DIYA),
  ).toBe(true);

  const panel = page.getByTestId('shrine-save');
  await expect(panel).toBeVisible();
  expect(await lit(page)).toEqual([SHRINE]);
  expect(await page.evaluate(() => window.__DS__?.state().sim?.paused)).toBe(true);
  const card = panel.locator('[data-slot="slot-2"]');
  await expect(card).toContainText('Empty');
  await card.click();
  await expect(panel).toContainText('Saved to Slot 2', { timeout: STATE_MS });
  await expect(panel).toBeHidden({ timeout: STATE_MS });
  expect(await flowState(page)).toBe('playing');
  const at = await page.evaluate(() => window.__DS__?.state().player?.feet);

  const list = await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.list());
  const saved = list?.find((s) => s.slot === 'slot-2');
  expect(saved?.status).toBe('ok');
  // The game time it was saved at (the clock runs on while the shrine builds: 22:00 or a little after).
  expect(saved?.meta).toMatchObject({ place: 'The shrine on the highway' });
  expect(String(saved?.meta?.time)).toMatch(/^22:\d\d$/);
  expect(typeof saved?.meta?.chapter).toBe('number');
  expect(saved?.thumbnail).toMatch(/^data:image\/jpeg;base64,/);

  // A new page: the title's Continue goes back to the shrine.
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  const cont = page.getByRole('button', { name: /Continue/ });
  await expect(cont).toBeEnabled();
  await cont.click();
  expect(await flowState(page)).toBe('loading');
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  // Restored at the shrine, in the forest: the click waits for a frame drawn there.
  await begin.click({ timeout: CI ? 180_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 90_000 : 5_000 }).toBe('playing');
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const back = await page.evaluate(() => window.__DS__?.state().player?.feet);
  for (let i = 0; i < 3; i++) expect(back?.[i]).toBeCloseTo(at?.[i] ?? Number.NaN, 0);
  expect(await lit(page)).toEqual([SHRINE]);
  expect(consoleErrors).toEqual([]);
});
