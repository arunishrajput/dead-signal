import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Keys and locks (P11.10) at Bhola Dhaba: the back room's door starts locked; tried without its
// key it rattles and stays shut, the prompt saying Locked; the key picked up in the PCO booth,
// the same door offers Unlock, opens and stays unlocked (`door:unlocked`, the world deltas); the
// back room's trunk gives up Bhola's iron nails into the jhola and is recorded as emptied. State and DOM
// only, so it runs on CI's software GL too.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const DOOR = 'poi:dhaba/door:back-room';
const KEY = 'poi:dhaba/item:back-room-key';
const TRUNK = 'poi:dhaba/container:trunk';

type DoorInfo = {
  id: string;
  state: string;
  center: [number, number, number];
  outward: [number, number, number];
};
type Hook = {
  doors?: { list(): DoorInfo[]; state(id: string): string | null };
  interaction?: { focus(): string | null; use(id: string): boolean };
  inventory?: {
    get(): { pouch: string[]; slots: ({ item: string; count: number } | null)[] };
  };
  buildings?: { castDown(x: number, z: number, fromY?: number): { y: number } | null };
};
type Deltas = { unlocked: string[]; taken: string[]; emptied: string[] };

const doorState = (page: Page): Promise<string | null | undefined> =>
  page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.state(id), DOOR);
const deltas = (page: Page): Promise<Deltas | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { worldDeltas?: Deltas } | undefined)?.worldDeltas,
  );
const verb = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('[data-testid="prompt-verb"]')?.textContent ?? null);

/** Stands 1.4 m out from the back-room door, facing it. */
async function faceDoor(page: Page): Promise<void> {
  await page.evaluate((id) => {
    const ds = window.__DS__ as unknown as Hook & NonNullable<typeof window.__DS__>;
    const d = ds.doors?.list().find((x) => x.id === id);
    if (!d) throw new Error(`no door ${id}`);
    const x = d.center[0] + d.outward[0] * 1.4;
    const z = d.center[2] + d.outward[2] * 1.4;
    const floor = ds.buildings?.castDown(x, z, d.center[1] + 1.5)?.y ?? d.center[1];
    const yawDeg = (Math.atan2(d.outward[0], d.outward[2]) * 180) / Math.PI;
    ds.teleport([x, floor + 0.02, z], { yawDeg, pitchDeg: 0 });
  }, DOOR);
}

test('pick up a key, unlock a door; a trunk behind it', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window.__DS__?.state() as { doors?: { bodies: number } } | undefined)?.doors?.bodies,
        ),
      { timeout: STATE_MS },
    )
    .toBe(2);
  expect(await doorState(page)).toBe('locked');

  // Without the key: a try rattles it, it stays shut, the prompt says Locked.
  await faceDoor(page);
  await expect
    .poll(() => page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus()), {
      timeout: STATE_MS,
    })
    .toBe(DOOR);
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect.poll(() => verb(page), { timeout: STATE_MS }).toBe('Locked');
  expect(await doorState(page)).toBe('locked');

  // The key from the booth: into the pouch, recorded as taken.
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id), KEY);
  await expect
    .poll(
      () => page.evaluate(() => (window.__DS__ as unknown as Hook).inventory?.get().pouch ?? []),
      { timeout: STATE_MS },
    )
    .toContain('item:key-dhaba-back-room');
  expect((await deltas(page))?.taken).toContain(KEY);

  // With it: Unlock, and it opens; unlocked for good.
  await faceDoor(page);
  await expect.poll(() => verb(page), { timeout: STATE_MS }).toBe('Unlock');
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect.poll(() => doorState(page), { timeout: STATE_MS }).toBe('open');
  expect((await deltas(page))?.unlocked).toEqual([DOOR]);

  // The trunk behind it gives up Bhola's nails (P17.1: the payal moved to the haveli).
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).interaction?.use(id), TRUNK);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window.__DS__ as unknown as Hook).inventory
              ?.get()
              .slots.find((s) => s?.item === 'item:nail')?.count ?? 0,
        ),
      { timeout: STATE_MS },
    )
    .toBeGreaterThanOrEqual(3);
  expect((await deltas(page))?.emptied).toEqual([TRUNK]);
  expect(consoleErrors).toEqual([]);
});
