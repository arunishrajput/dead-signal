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

// The settings menu (P12.6): opened from the title, one setting of each kind changed through the
// UI (a slider, a checkbox, a select, a rebind by pressing a key) shows in the store at once, is
// written to IndexedDB and is still there after a reload; opened over a paused game, the FOV and
// the master volume follow once play resumes. DOM and `__DS__` state only, so it runs on CI too.

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 30_000 : 10_000 };

type Settings = {
  quality: string;
  fovDeg: number;
  volume: Record<string, number>;
  subtitles: { enabled: boolean; size: string; background: boolean };
  accessibility: Record<string, boolean>;
  bindings: Record<string, string[] | undefined>;
};
type Hook = {
  settings: { get(): Settings };
  flowSend(action: string): boolean;
  audio?: { engine: { master: GainNode } };
};

/** The live settings (JSON: the store's functions stay behind). */
const live = (page: Page): Promise<Settings> =>
  page.evaluate(
    () => JSON.parse(JSON.stringify((window.__DS__ as unknown as Hook).settings.get())) as Settings,
  );

/** The settings as written to IndexedDB (idb-keyval's default store; null before any write). */
const stored = (page: Page): Promise<Settings | null> =>
  page.evaluate(
    () =>
      new Promise<Settings | null>((resolve) => {
        const open = indexedDB.open('keyval-store');
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction('keyval', 'readonly').objectStore('keyval').get('ds:settings');
          get.onerror = () => resolve(null);
          get.onsuccess = () => {
            resolve((get.result as { data?: Settings } | undefined)?.data ?? null);
            db.close();
          };
        };
      }),
  );

const flowSend = (page: Page, action: string): Promise<boolean> =>
  page.evaluate((a) => (window.__DS__ as unknown as Hook).flowSend(a), action);

test('from the title: a slider, a checkbox, a select and a rebind apply live and persist', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /Settings/ }).click();
  const screen = page.getByTestId('settings-screen');
  await expect(screen).toBeVisible();
  expect(await flowState(page)).toBe('settings');

  // A select with a recompile: "Applying…" shows, then clears.
  await page.evaluate(() => {
    const w = window as unknown as { __sawApplying?: boolean };
    w.__sawApplying = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-applying="true"]')) w.__sawApplying = true;
    }).observe(document.body, { subtree: true, attributes: true, childList: true });
  });
  await page.getByRole('combobox', { name: 'Quality' }).selectOption('medium');
  await expect.poll(async () => (await live(page)).quality, POLL).toBe('medium');
  expect(await page.evaluate(() => (window as { __sawApplying?: boolean }).__sawApplying)).toBe(
    true,
  );
  await expect(page.locator('[data-applying="true"]')).toHaveCount(0, POLL);

  // A slider.
  await page.getByRole('tab', { name: /Audio/ }).click();
  await page.getByRole('slider', { name: 'Music' }).fill('35');
  await expect.poll(async () => (await live(page)).volume.music, POLL).toBe(0.35);

  // A checkbox and a select.
  await page.getByRole('tab', { name: /Accessibility/ }).click();
  await page.getByRole('checkbox', { name: 'Reduce motion' }).check();
  await page.getByRole('combobox', { name: 'Subtitle size' }).selectOption('large');
  await expect
    .poll(async () => {
      const s = await live(page);
      return [s.accessibility.reduceMotion, s.subtitles.size];
    }, POLL)
    .toEqual([true, 'large']);

  // A rebind: Add for Jump, then a key.
  await page.getByRole('tab', { name: /Controls/ }).click();
  await page.getByRole('button', { name: 'Add a binding for Jump' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Binding Jump' })).toBeVisible();
  await page.keyboard.press('KeyJ');
  await expect.poll(async () => (await live(page)).bindings.jump, POLL).toContain('key:KeyJ');
  // The capture is over: Esc leaves the menu.
  await page.keyboard.press('Escape');
  await expect.poll(() => flowState(page), POLL).toBe('title');

  // Written to IndexedDB, then still there after a reload.
  const changed = (s: Settings | null) =>
    s && {
      quality: s.quality,
      music: s.volume.music,
      reduceMotion: s.accessibility.reduceMotion,
      size: s.subtitles.size,
      jump: s.bindings.jump?.includes('key:KeyJ'),
    };
  const expected = {
    quality: 'medium',
    music: 0.35,
    reduceMotion: true,
    size: 'large',
    jump: true,
  };
  await expect.poll(async () => changed(await stored(page)), POLL).toEqual(expected);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({
    timeout: LOAD_TIMEOUT_MS,
  });
  expect(changed(await live(page))).toEqual(expected);
  expect(consoleErrors).toEqual([]);
});

test('over a paused game: the FOV and the master volume follow, Back returns to the pause', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'a game loads; CI draws in software');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().audio?.context), POLL)
    .toBe('running');

  await page.keyboard.press('Escape');
  await expect.poll(() => flowState(page), POLL).toBe('paused');
  // The pause menu's own entry to the settings is P12.7's.
  expect(await flowSend(page, 'openSettings')).toBe(true);
  await expect(page.getByTestId('settings-screen')).toBeVisible();

  await page.getByRole('slider', { name: 'Field of view' }).fill('90');
  await page.getByRole('tab', { name: /Audio/ }).click();
  await page.getByRole('slider', { name: 'Master volume' }).fill('50');
  await expect
    .poll(async () => {
      const s = await live(page);
      return [s.fovDeg, s.volume.master];
    }, POLL)
    .toEqual([90, 0.5]);
  // The FOV shows behind the menu at once, the world still paused.
  expect(await page.evaluate(() => window.__DS__?.state().camera?.fovDeg)).toBeCloseTo(90, 1);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect.poll(() => flowState(page), POLL).toBe('paused');
  expect(await flowSend(page, 'resume')).toBe(true);
  await expect.poll(() => flowState(page), POLL).toBe('playing');

  // Still 90 in play; the engine eases the master gain.
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().camera?.fovDeg), POLL)
    .toBeCloseTo(90, 1);
  await expect
    .poll(
      () => page.evaluate(() => (window.__DS__ as unknown as Hook).audio?.engine.master.gain.value),
      POLL,
    )
    .toBeCloseTo(0.5, 2);
  expect(consoleErrors).toEqual([]);
});
