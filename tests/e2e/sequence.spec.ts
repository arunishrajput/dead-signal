import type { Page } from '@playwright/test';
import {
  expect,
  flowState,
  LOAD_TIMEOUT_MS,
  openGame,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// Scripted sequences (P15.3): the sample runs (the screen fades toward black and back, the hour
// and the weather change, a note and a flag at its end); a debug skip applies what lasts at once;
// a save taken mid-way loads with the sequence finished as a skip would (flag, time, no fade).

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const SAMPLE = 'sequence:test.sample';

type Hook = {
  sequence: { run(id: string): boolean; skip(): void };
  narrative: { setFlag(key: string, value?: boolean): void };
  setTime(hhmm: string): void;
  save: { save(slot: string): Promise<{ ok: boolean }> };
  flowSend(action: unknown): void;
};
type State = {
  sequence?: { running: string | null; t: number | null };
  narrative?: { flags: Record<string, unknown>; notes: string[] };
  screenFx?: { fade: number };
  time?: { hhmm: string };
  weather?: { weather?: string; target?: string };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__?.state() ?? {}) as unknown as State);
const hook = (page: Page, fn: (ds: Hook) => unknown): Promise<unknown> =>
  page.evaluate(`(${fn.toString()})(window.__DS__)`);

test('a scripted sequence runs, skips in debug, and is save-safe', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'two world loads; CI draws in software');
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // It runs: the fade comes in mid-way, then everything lands at the end.
  expect(await hook(page, (ds) => ds.sequence.run('sequence:test.sample'))).toBe(true);
  await expect.poll(async () => (await state(page)).sequence?.running).toBe(SAMPLE);
  await expect
    .poll(async () => (await state(page)).screenFx?.fade ?? 0, { timeout: STATE_MS })
    .toBeGreaterThan(0.4);
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBeNull();
  let s = await state(page);
  expect(s.narrative?.flags['flag:test.sequence-done']).toBe(true);
  expect(s.narrative?.notes).toContain('note:any.second-call');
  expect(s.time?.hhmm.startsWith('21:')).toBe(true);
  await expect.poll(async () => (await state(page)).screenFx?.fade, { timeout: STATE_MS }).toBe(0);

  // A debug skip: what lasts at once, no fade.
  await hook(page, (ds) => {
    ds.setTime('19:00');
    ds.narrative.setFlag('flag:test.sequence-done', false);
    ds.sequence.run('sequence:test.sample');
    ds.sequence.skip();
  });
  s = await state(page);
  expect(s.sequence?.running).toBeNull();
  expect(s.narrative?.flags['flag:test.sequence-done']).toBe(true);
  expect(s.time?.hhmm.startsWith('21:')).toBe(true);
  expect(s.screenFx?.fade).toBe(0);

  // Save-safe: saved a second in, it loads finished.
  await hook(page, (ds) => {
    ds.setTime('19:00');
    ds.narrative.setFlag('flag:test.sequence-done', false);
    ds.sequence.run('sequence:test.sample');
  });
  await expect
    .poll(async () => (await state(page)).sequence?.t ?? 0, { timeout: STATE_MS })
    .toBeGreaterThan(1);
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save.save('slot-1')),
  ).toMatchObject({
    ok: true,
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({
    timeout: LOAD_TIMEOUT_MS,
  });
  await page.evaluate(() => {
    const send = (window.__DS__ as unknown as Hook).flowSend;
    send('bootComplete');
    send({ type: 'loadGame', slot: 'slot-1' });
  });
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 30_000 : 5_000 }).toBe('playing');
  await simulateOnlyOnCI(page);
  s = await state(page);
  expect(s.sequence?.running).toBeNull();
  expect(s.narrative?.flags['flag:test.sequence-done']).toBe(true);
  expect(s.time?.hhmm.startsWith('21:')).toBe(true);
  expect(s.screenFx?.fade ?? 0).toBe(0);
  expect(consoleErrors).toEqual([]);
});
