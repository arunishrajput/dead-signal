import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Reverb zones (BUILD_PLAN P9.6): enclosed volumes (the greybox's dark room, the dhaba's rooms
// since P10.6) switch the reverb to a room; outdoors follows the ambience zone. State only (CI
// draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 15_000 };
const reverb = (page: Page) => page.evaluate(() => window.__DS__?.state().reverb);
/** The buildings' debug hook (P10.3), as far as this spec reads it. */
type BuildingsHook = {
  buildings?: {
    poi(id: string): { markers: Record<string, [number, number, number]> } | null;
  };
};
const allReady = async (page: Page) =>
  Object.values((await reverb(page))?.ready ?? { none: false }).every(Boolean);

test('the greybox’s dark room is a room; outside is open', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(() => allReady(page), POLL).toBe(true);
  expect((await reverb(page))?.space).toBe('open');
  await page.evaluate(() => window.__DS__?.teleport('roomCenter', { yawDeg: 90 }));
  await expect.poll(async () => (await reverb(page))?.space, POLL).toBe('room');
  expect((await reverb(page))?.levels).toMatchObject({ room: 1, open: 0 });
  await page.evaluate(() => window.__DS__?.teleport('spawn'));
  await expect.poll(async () => (await reverb(page))?.space, POLL).toBe('open');
  expect(consoleErrors).toEqual([]);
});

test('entering the dhaba changes the reverb', async ({ page, renderer, consoleErrors }) => {
  test.slow(true, 'the open world compiles cold in each fresh worker; CI draws in software');
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'time=22:00&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);
  await expect.poll(() => allReady(page), POLL).toBe(true);
  // The junction is a meadow: the valley's echoes.
  await expect.poll(async () => (await reverb(page))?.space, POLL).toBe('valley');
  // Into the dhaba's back room (P10.6; its room is an ambient volume with the `room` space). The
  // marker is feet on the floor: `level.castDown` would land on the roof.
  const backRoom = await page.evaluate(
    () =>
      (window.__DS__ as unknown as BuildingsHook).buildings?.poi('poi:dhaba')?.markers[
        'back-room'
      ] ?? null,
  );
  expect(backRoom).not.toBeNull();
  await page.evaluate(
    (at) => window.__DS__?.teleport(at as [number, number, number], { yawDeg: 0 }),
    backRoom,
  );
  await expect.poll(async () => (await reverb(page))?.space, POLL).toBe('room');
  expect((await reverb(page))?.levels).toMatchObject({ room: 1, valley: 0 });
  // Back out into the yard.
  await page.evaluate(() => {
    const ds = window.__DS__;
    const y = ds?.level.castDown(-860, -720)?.y ?? 43.6;
    ds?.teleport([-860, y + 0.05, -720], { yawDeg: 0 });
  });
  await expect.poll(async () => (await reverb(page))?.space, POLL).toBe('valley');
  expect(consoleErrors).toEqual([]);
});
