import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 120_000 : 30_000, intervals: [250, 500, 1_000] };

type CreatureInfo = {
  id: string;
  state: string;
  label: string;
  awareness: number;
  level: number;
  seesPlayer: boolean;
  pos: [number, number, number];
};

const creature = (page: Page, id: string) =>
  page.evaluate(
    (cid) =>
      (window.__DS__?.creatures.list() as CreatureInfo[] | undefined)?.find((c) => c.id === cid) ??
      null,
    id,
  );

const stateOf = async (page: Page, id: string) => (await creature(page, id))?.state ?? null;

/**
 * BUILD_PLAN P13.7's flow, asserted on the brain's transitions: spawned near the player in the
 * dark (out of her sight) → a noise → `investigate` → the torch on: line of sight → `chase` → the
 * player hides where she can't follow (the dhaba's back room, its door locked) → `search` → she
 * loses them → `wander`. The dice are pinned so she doesn't pick the spot by luck.
 */
test('the Chudail hears, investigates, sees, chases, searches and loses a hidden player', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold; CI simulates in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba&time=22:30&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  // The navmesh around the player (P13.1), streamed once wanted (P13.9).
  await page.evaluate(() => window.__DS__?.nav.want(true));
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const feet = window.__DS__?.state().player?.feet;
          return feet ? (window.__DS__?.nav.ready(feet[0] + 20, feet[2]) ?? false) : false;
        }),
      POLL,
    )
    .toBe(true);
  await page.evaluate(() => window.__DS__?.creatures.fixRoll(0.99));

  // Out of her dark sight range (30 m) along the highway.
  const id = await page.evaluate(() => {
    const feet = window.__DS__?.state().player?.feet;
    if (!feet) return null;
    return window.__DS__?.spawn('chudail', [feet[0] + 34, feet[1], feet[2]]) ?? null;
  });
  expect(id).toBeTruthy();
  const cid = id as string;
  await expect.poll(() => stateOf(page, cid), POLL).toBe('wander');

  // Noises (each a bell's 40 m, heard at ~34 m) until she comes to look.
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__DS__?.creatures.noise(40));
      return stateOf(page, cid);
    }, POLL)
    .toBe('investigate');

  // The torch: lit, she sees the player at 40 m, and gives chase.
  await page.evaluate(() => window.__DS__?.input.press('flashlight'));
  await expect.poll(() => stateOf(page, cid), POLL).toBe('chase');

  // Into the back room's charpai: its door is locked, she can't follow.
  const hid = await page.evaluate(() => window.__DS__?.hiding.enter('poi:dhaba/hide:charpai'));
  expect(hid).toBe(true);
  await expect.poll(() => stateOf(page, cid), POLL).toBe('search');
  await expect
    .poll(() => stateOf(page, cid), { ...POLL, timeout: CI ? 240_000 : 90_000 })
    .toBe('wander');

  // The states she went through, in order: the AC's, with a stalk allowed between the glimpse
  // and the chase (GDD §8.1: investigate → stalk → chase is hers too).
  const log = (await page.evaluate(() => window.__DS__?.creatures.log())) as string[];
  const visited = [log[0]?.split('>')[0], ...log.map((t) => t.split('>')[1])];
  const want = ['wander', 'investigate', 'chase', 'search', 'wander'];
  let at = -1;
  for (const state of want) {
    const i = visited.indexOf(state, at + 1);
    expect(
      i,
      `${state} after ${want.slice(0, want.indexOf(state)).join(', ')} in ${log}`,
    ).toBeGreaterThan(at);
    at = i;
  }
  expect(visited.slice(0, visited.indexOf('chase')).every((v) => v !== 'search')).toBe(true);
  // The player lived; the hide counted for her learning.
  expect(await page.evaluate(() => window.__DS__?.state().flow)).toBe('playing');
  const habits = await page.evaluate(() => window.__DS__?.state().ai?.habits);
  expect(habits?.hidesUsed['under-charpai']).toBe(1);
  expect(consoleErrors).toEqual([]);
});
