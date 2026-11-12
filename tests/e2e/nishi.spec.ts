import type { Page } from '@playwright/test';
import { expect, flowState, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The Nishi (P14.5, GDD §7.9): a voice calls the player's name from behind; for 6 s after each
// call, turning toward it is fatal; looking away (or covering the ears) lets them live. State
// only (CI draws in software), in the greybox (the Nishi is in every level).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 60_000 : 20_000 };

type Call = { x: number; z: number; atS: number; distM: number };
type Hook = {
  nishi: {
    call(voice?: string, third?: boolean): boolean;
    state(): { phase: string; ended: string | null; calls: Call[] };
  };
};
const nishi = (page: Page) => page.evaluate(() => (window.__DS__ as unknown as Hook).nishi.state());

test.beforeEach(async ({ page, renderer }) => {
  test.skip(renderer === 'webgpu', 'the rule is logic, not rendering');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
});

test('turning toward the call: the Nishi takes the player', async ({ page, consoleErrors }) => {
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).nishi.call('sharda'))).toBe(
    true,
  );
  const first = (await nishi(page)).calls[0] as Call;
  // Face the voice, where it called from.
  await page.evaluate(
    ([x, z]) => {
      const ds = window.__DS__;
      const feet = ds?.state().player?.feet as [number, number, number];
      const yawDeg = (Math.atan2(-(x - feet[0]), -(z - feet[2])) * 180) / Math.PI;
      ds?.teleport(feet, { yawDeg });
    },
    [first.x, first.z] as const,
  );
  await expect.poll(async () => (await nishi(page)).ended, POLL).toBe('taken');
  await expect.poll(() => flowState(page), POLL).toBe('dead');
  expect(consoleErrors).toEqual([]);
});

test('looking away: the calls pass and the player lives', async ({ page, consoleErrors }) => {
  test.slow();
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).nishi.call('bhola'))).toBe(
    true,
  );
  // Two calls, the second 3–5 s after the first, each with a 6 s window: over within ~12 s.
  await expect.poll(async () => (await nishi(page)).calls.length, POLL).toBe(2);
  await expect
    .poll(async () => (await nishi(page)).ended, { timeout: POLL.timeout + 15_000 })
    .toBe('survived');
  expect(await flowState(page)).toBe('playing');
  expect(consoleErrors).toEqual([]);
});

test('covering the ears breaks the call', async ({ page, consoleErrors }) => {
  expect(await page.evaluate(() => (window.__DS__ as unknown as Hook).nishi.call('jaiswal'))).toBe(
    true,
  );
  await page.evaluate(() => window.__DS__?.input.hold('coverEars'));
  await expect.poll(async () => (await nishi(page)).ended, POLL).toBe('broken');
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  expect(await flowState(page)).toBe('playing');
  expect(consoleErrors).toEqual([]);
});
