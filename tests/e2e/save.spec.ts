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

// Saving and loading (P12.2–P12.4): a game saved at the dhaba (the player moved, an item picked
// up, the back room unlocked) survives a page reload: loading the slot puts the player back where
// they stood, with what they carried and the door unlocked. State only (CI draws in software).

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const DOOR = 'poi:dhaba/door:back-room';

type Hook = {
  doors?: { list(): DoorInfo[]; state(id: string): string | null };
  interaction?: { use(id: string): boolean };
  inventory?: {
    add(id: string, n?: number): unknown;
    get(): { slots: unknown[]; pouch: string[] };
  };
  buildings?: { castDown(x: number, z: number, fromY?: number): { y: number } | null };
  save?: { save(slot: string): Promise<{ ok: boolean }> };
  flowSend?: (action: unknown) => boolean;
};
type DoorInfo = { id: string; center: [number, number, number]; outward: [number, number, number] };

const hook = (page: Page) => page.evaluate(() => Object.keys(window.__DS__ ?? {}).includes('save'));
const doorState = (page: Page): Promise<string | null | undefined> =>
  page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.state(id), DOOR);
const doorsBuilt = (page: Page) =>
  page.evaluate(
    () => (window.__DS__?.state() as { doors?: { bodies: number } } | undefined)?.doors?.bodies,
  );

test('a save restores position, inventory and a door after a page reload', async ({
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
  await expect.poll(() => doorsBuilt(page), { timeout: STATE_MS }).toBe(2);
  expect(await hook(page)).toBe(true);

  // Unlock the back room with its key, take a cell, then stand somewhere else on the verandah.
  await page.evaluate((id) => {
    const ds = window.__DS__ as unknown as Hook & NonNullable<typeof window.__DS__>;
    ds.inventory?.add('item:key-dhaba-back-room');
    ds.inventory?.add('item:cell', 2);
    const d = ds.doors?.list().find((x) => x.id === id);
    if (!d) throw new Error(`no door ${id}`);
    const x = d.center[0] + d.outward[0] * 1.4;
    const z = d.center[2] + d.outward[2] * 1.4;
    const floor = ds.buildings?.castDown(x, z, d.center[1] + 1.5)?.y ?? d.center[1];
    const yawDeg = (Math.atan2(d.outward[0], d.outward[2]) * 180) / Math.PI;
    ds.teleport([x, floor + 0.02, z], { yawDeg, pitchDeg: 0 });
  }, DOOR);
  await expect
    .poll(
      () => page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id), DOOR),
      {
        timeout: STATE_MS,
      },
    )
    .toBe(true);
  await expect.poll(() => doorState(page), { timeout: STATE_MS }).not.toBe('locked');
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const before = await page.evaluate(() => window.__DS__?.state().player?.feet);
  const carried = await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.get());
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.save('slot-1')),
  ).toMatchObject({ ok: true });

  // A new page: the boot screen, then a load of the slot.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({
    timeout: LOAD_TIMEOUT_MS,
  });
  await page.evaluate(() => {
    const send = (window.__DS__ as unknown as Hook).flowSend;
    send?.('bootComplete');
    send?.({ type: 'loadGame', slot: 'slot-1' });
  });
  expect(await flowState(page)).toBe('loading');
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 30_000 : 5_000 }).toBe('playing');
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);

  const after = await page.evaluate(() => window.__DS__?.state().player?.feet);
  expect(after).toBeDefined();
  for (let i = 0; i < 3; i++) expect(after?.[i]).toBeCloseTo(before?.[i] ?? Number.NaN, 0);
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.get())).toEqual(
    carried,
  );
  await expect.poll(() => doorsBuilt(page), { timeout: STATE_MS }).toBe(2);
  expect(await doorState(page)).not.toBe('locked');
  expect(consoleErrors).toEqual([]);
});
