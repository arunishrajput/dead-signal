import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The Midnight Broadcast (P15.5): Night 1 held at 23:55, let go in the bazaar's chowk; at midnight
// the broadcast takes the town: the player's set on at 1008 kHz, the Listeners awake, the Other
// Kalaghat in; with ears open "Vikram Negi" is heard (its flag); at its end the
// town comes back, the night's flag is set, the minutes are lost and the game autosaves.
// (Screenshots of the Other Kalaghat on both renderers: P15.5's runtime check, Playwright MCP.)

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 30_000;

type Hook = {
  skipTo(id: string, beat?: string): void;
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  inventory: { add(id: string): void };
  listeners: { ward(x: number, z: number): void };
  broadcast: { finish(): void };
  save: { list(): Promise<{ slot: string }[]> };
};
type State = {
  broadcast?: { night: number | null; t: number | null; heard: boolean; other: number };
  narrative?: { flags: Record<string, unknown> };
  radioItem?: { on: boolean; freqKhz: number };
  listeners?: { active: boolean };
  time?: { hhmm: string; minutes: number };
  fear?: { bpm: number };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__?.state() ?? {}) as unknown as State);

test('the Midnight Broadcast: the town turns, the name is heard, the town comes back', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the broadcast runs ~25 s of sim time; CI draws in software');
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);

  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.inventory.add('item:radio');
    ds.skipTo('n1', 'held');
  });
  // Into the chowk (a ward keeps the Listeners' grab off the test): the hold lets go.
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.teleport([4, ds.terrain.heightAt(4, 12) + 0.05, 12], { yawDeg: 150 });
    ds.listeners.ward(4, 12);
  });
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(1);
  let s = await state(page);
  expect(s.radioItem).toMatchObject({ on: true, freqKhz: 1008 });
  expect(s.listeners?.active).toBe(true);
  await expect
    .poll(async () => (await state(page)).broadcast?.other ?? 0, { timeout: STATE_MS })
    .toBeGreaterThan(0.95);

  // Ears open when the name is read (20 s in, said a second later).
  await expect
    .poll(async () => (await state(page)).broadcast?.heard, { timeout: STATE_MS })
    .toBe(true);
  s = await state(page);
  // (The heart's spike isn't checked here: the test's ward is a safe circle, where fear fades fast.)
  expect(s.narrative?.flags['flag:n1.name-heard']).toBe(true);

  // Its end (finished early): the town back, the flag, the minutes lost, the autosave.
  const before = s.time?.minutes ?? 0;
  await page.evaluate(() => (window.__DS__ as unknown as Hook).broadcast.finish());
  s = await state(page);
  expect(s.narrative?.flags['flag:n1.broadcast-done']).toBe(true);
  expect(s.listeners?.active).toBe(false);
  await expect
    .poll(async () => (await state(page)).time?.minutes ?? 0, { timeout: STATE_MS })
    .toBeGreaterThanOrEqual(before + 20);
  await expect
    .poll(async () => (await state(page)).broadcast?.other, { timeout: STATE_MS })
    .toBe(0);
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => (window.__DS__ as unknown as Hook).save.list())).map(
          (x) => x.slot,
        ),
      { timeout: STATE_MS },
    )
    .toContain('auto');
  expect(consoleErrors).toEqual([]);
});
