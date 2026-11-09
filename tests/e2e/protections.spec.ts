import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Folk protections (P11.9, GDD §7.6) in Bhola Dhaba's hall: a filled diya used from the inventory
// starts placing (the prompt says Place); held for its 2.5 s on the floor ahead it goes down
// lit (a match spent), a 6 m safe circle in force and drawn in debug, a lamp in the pool; a salt
// line poured; a diya placed without matches stays unlit until lit by hand. State only, so it
// runs on CI's software GL too.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type Ward = { id: string; source: string; shape: { kind: string; radiusM?: number } };
type ProtState = {
  placing: string | null;
  valid: boolean;
  volumesShown: boolean;
  diyas: { id: string; lit: boolean }[];
};
type Hook = {
  inventory?: {
    add(id: string, n?: number): number;
    use(id: string): { ok: boolean };
    get(): { slots: ({ item: string; count: number; charges: number | null } | null)[] };
  };
  protections?: { wards(): Ward[] };
  buildings?: { poi(id: string): { markers: Record<string, [number, number, number]> } | null };
  interaction?: { use(id: string): boolean; ids(): string[] };
};

const prot = (page: Page): Promise<ProtState | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { protections?: ProtState })?.protections,
  );
const wards = (page: Page): Promise<Ward[]> =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).protections?.wards() ?? []);
const charges = (page: Page, item: string): Promise<number | null> =>
  page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).inventory?.get().slots.find((s) => s?.item === id)
        ?.charges ?? null,
    item,
  );

/** Stands at the hall marker looking at the floor ahead (in reach). */
async function lookAtHallFloor(page: Page, sideM = 0): Promise<void> {
  await page.evaluate((side) => {
    const ds = window.__DS__ as unknown as Hook & NonNullable<typeof window.__DS__>;
    const hall = ds.buildings?.poi('poi:dhaba')?.markers.hall;
    if (!hall) throw new Error('no hall marker');
    ds.teleport([hall[0] + side, hall[1] + 0.02, hall[2]], { yawDeg: 180, pitchDeg: -60 });
  }, sideM);
}

/** Holds `interact` for `ms` of page time. */
const holdInteract = (page: Page, ms: number): Promise<void> =>
  page.evaluate(async (t) => {
    window.__DS__?.input.hold('interact');
    await new Promise((r) => setTimeout(r, t));
    window.__DS__?.input.release('interact');
  }, ms);

test('place and light a diya: its safe radius in debug; salt; an unlit diya lit by hand', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // The world compiles cold in each fresh worker (~20 s), and CI draws in software: test.slow's
  // 3 min ran out on the P12 close's slower runner (3.1 min).
  test.setTimeout(CI ? 360_000 : 180_000);
  // Not `?debug` (its overlay and panel slow CI's software GL past the start's playing poll):
  // the volumes are shown through the hook instead.
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);

  await page.evaluate(() => {
    (window.__DS__ as unknown as { protections?: { show(on: boolean): void } }).protections?.show(
      true,
    );
    const inv = (window.__DS__ as unknown as Hook).inventory;
    inv?.add('item:diya-filled', 2);
    inv?.add('item:matches');
    inv?.add('item:salt');
  });
  await lookAtHallFloor(page);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.use('item:diya-filled'));
  await expect.poll(async () => (await prot(page))?.valid, { timeout: STATE_MS }).toBe(true);
  expect((await prot(page))?.placing).toBe('placeDiya');
  await expect(page.getByTestId('prompt-verb')).toHaveText('Place');

  // Held through its 2.5 s: down and lit, a match spent; its 6 m circle in force and drawn.
  await holdInteract(page, CI ? 8000 : 3200);
  await expect
    .poll(async () => (await prot(page))?.diyas.map((d) => d.lit), { timeout: STATE_MS })
    .toEqual([true]);
  expect(await charges(page, 'item:matches')).toBe(9);
  const circle = (await wards(page)).find((w) => w.source === 'diya');
  expect(circle?.shape).toMatchObject({ kind: 'circle', radiusM: 6 });
  expect((await prot(page))?.volumesShown).toBe(true);

  // Salt: held through its 2 s, a 3 m line poured; a charge spent.
  await lookAtHallFloor(page, 1);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.use('item:salt'));
  await expect.poll(async () => (await prot(page))?.valid, { timeout: STATE_MS }).toBe(true);
  await holdInteract(page, CI ? 6000 : 2400);
  await expect
    .poll(async () => (await wards(page)).some((w) => w.source === 'salt'), { timeout: STATE_MS })
    .toBe(true);
  expect(await charges(page, 'item:salt')).toBe(2);

  // Without matches the second diya goes down unlit; with one, lit by hand.
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook & {
      inventory: { remove(id: string, n: number): number };
    };
    ds.inventory.remove('item:matches', 1);
  });
  await lookAtHallFloor(page, -1);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.use('item:diya-filled'));
  await expect.poll(async () => (await prot(page))?.valid, { timeout: STATE_MS }).toBe(true);
  await holdInteract(page, CI ? 8000 : 3200);
  await expect
    .poll(async () => (await prot(page))?.diyas.map((d) => d.lit), { timeout: STATE_MS })
    .toEqual([true, false]);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.add('item:matches'));
  const unlit = await page.evaluate(
    () =>
      (window.__DS__ as unknown as Hook).interaction?.ids().find((id) => id.includes('/diya:')) ??
      null,
  );
  expect(unlit).not.toBeNull();
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id ?? ''), unlit);
  await expect
    .poll(async () => (await prot(page))?.diyas.map((d) => d.lit), { timeout: STATE_MS })
    .toEqual([true, true]);
  expect(consoleErrors).toEqual([]);
});
