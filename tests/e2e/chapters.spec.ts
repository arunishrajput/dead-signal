import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The chapter manager (P15.4): `__DS__.skipTo` goes through every chapter (the Prologue to the
// Epilogue), each with its card and night; the 23:55 hold waits at the dhaba and lets go at the
// bazaar's chowk; Night 1's riddle answered brings its dawn: Night 2's card, the clock at 18:30 of
// Night 2, and an autosave.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const CHAPTERS = [
  ['prologue', 0],
  ['n1', 1],
  ['n2', 2],
  ['n3', 3],
  ['n4', 4],
  ['n5', 5],
  ['epilogue', 5],
] as const;

type Hook = {
  skipTo(id: string, beat?: string): void;
  narrative: { setFlag(key: string, value?: boolean): void };
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  save: { list(): Promise<{ slot: string }[]> };
};
type Chapter = {
  id: string;
  night: number;
  started: string | null;
  card: { chapter: string; closing: boolean } | null;
  holding: string | null;
};
const chapter = (page: Page): Promise<Chapter | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { chapter?: Chapter } | undefined)?.chapter,
  );
const ds = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(
    ([f, a]) => {
      const parts = (f as string).split('.');
      let target: unknown = window.__DS__;
      let self: unknown = target;
      for (const p of parts) {
        self = target;
        target = (target as Record<string, unknown>)[p];
      }
      return (target as (...x: unknown[]) => unknown).apply(self, a as unknown[]);
    },
    [fn, args] as const,
  );

test('chapters: skip through every one; the hold; a dawn', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  test.setTimeout(5 * 60_000);
  // A debug start (P16.1): Night 1's dusk at the dhaba, as a new game began before the Prologue.
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // A new game starts Night 1 (test builds show no first card).
  await expect.poll(async () => (await chapter(page))?.started, { timeout: STATE_MS }).toBe('n1');

  for (const [id, night] of CHAPTERS) {
    await ds(page, 'skipTo', id);
    await expect.poll(async () => (await chapter(page))?.started, { timeout: STATE_MS }).toBe(id);
    const c = await chapter(page);
    expect(c?.night).toBe(night);
    await expect(page.getByTestId('chapter-card')).toHaveAttribute('data-chapter', id);
  }

  // The hold: Night 1 at 23:55, waiting at the dhaba, let go at the chowk.
  await ds(page, 'skipTo', 'n1', 'held');
  await expect
    .poll(async () => (await chapter(page))?.holding, { timeout: STATE_MS })
    .toBe('broadcast');
  await page.waitForTimeout(600);
  expect((await chapter(page))?.holding).toBe('broadcast');
  await page.evaluate(() => {
    const h = window.__DS__ as unknown as Hook;
    h.teleport([4, h.terrain.heightAt(4, 4) + 0.05, 4]);
  });
  await expect.poll(async () => (await chapter(page))?.holding, { timeout: STATE_MS }).toBeNull();

  // The dawn: Riddle 1 answered.
  await ds(page, 'narrative.setFlag', 'flag:n1.riddle-done');
  await expect
    .poll(async () => (await chapter(page))?.card, { timeout: STATE_MS })
    .toMatchObject({ chapter: 'n2', closing: true });
  await expect.poll(async () => (await chapter(page))?.started, { timeout: STATE_MS }).toBe('n2');
  expect((await chapter(page))?.night).toBe(2);
  expect(await page.evaluate(() => window.__DS__?.state().time?.hhmm)).toMatch(/^18:3/);
  // The autosave waits out any scene still running (P18.6): the skips above queued every
  // chapter's start scenes, so allow its whole give-up time.
  await expect
    .poll(
      async () =>
        ((await ds(page, 'save.list')) as { slot: string }[] | undefined)?.map((s) => s.slot),
      { timeout: 130_000 },
    )
    .toContain('auto');
  expect(consoleErrors).toEqual([]);
});
