import type { Page } from '@playwright/test';
import { expect, flowState, LOAD_TIMEOUT_MS, openGame, startGame, test } from './fixtures.ts';

// The title (P12.5, GDD §11): the radio's dial menu by keyboard, mouse and gamepad, Continue and
// Load with saves, Settings and Credits there and back, and a damaged save's notice. DOM and flow
// state only (the title draws no 3D), so it runs on CI's software GL.

const CI = !!process.env.CI;

type Hook = {
  save?: { save(slot: string): Promise<{ ok: boolean }> };
};

/** The pad `installPad` fakes: the test taps its buttons through `window.__pad`. */
type FakePad = { tap(button: number): void };
declare global {
  interface Window {
    __pad?: FakePad;
  }
}

/** Boot screen → Continue (by keyboard: it has focus) → the title with its dial. */
async function toTitle(page: Page): Promise<void> {
  const boot = page.getByRole('button', { name: 'Continue' });
  await expect(boot).toBeFocused({ timeout: LOAD_TIMEOUT_MS });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('title-screen')).toBeVisible();
  await expect(page.getByTestId('dial-menu')).toBeVisible();
}

const tuned = (page: Page): Promise<string | null> =>
  page
    .getByTestId('dial-menu')
    .locator('[aria-current="true"]')
    .getAttribute('data-station', { timeout: 5_000 });

/** Writes a value under an IndexedDB key in idb-keyval's default store (where saves live). */
async function putRaw(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(
    async ([k, v]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onupgradeneeded = () => req.result.createObjectStore('keyval');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('keyval', 'readwrite');
        tx.objectStore('keyval').put(v, k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    [key, value] as const,
  );
}

/**
 * Adds what the shrine writes with a save (P12.4) to a stored one: the meta (chapter, game time,
 * place) and a picture of the moment (the debug hook's save takes none).
 */
async function addMeta(page: Page, slot: string, meta: Record<string, string | number>) {
  await page.evaluate(
    async ([s, m]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 144;
      const g = canvas.getContext('2d');
      if (g) {
        g.fillStyle = '#1a2026';
        g.fillRect(0, 0, 256, 144);
      }
      const thumbnail = canvas.toDataURL('image/jpeg', 0.7);
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const store = db.transaction('keyval', 'readwrite').objectStore('keyval');
        const get = store.get(`ds:save:${s}`);
        get.onsuccess = () => {
          const file = { ...get.result, meta: { ...get.result.meta, ...m }, thumbnail };
          const put = store.put(file, `ds:save:${s}`);
          put.onsuccess = () => resolve();
          put.onerror = () => reject(put.error);
        };
        get.onerror = () => reject(get.error);
      });
      db.close();
    },
    [slot, meta] as const,
  );
}

/**
 * A standard-mapping pad the page reads through `navigator.getGamepads()`. A tap holds a button
 * down for exactly one read, so a menu polling once a frame sees one press however slow the
 * frames are (a held button repeats after a delay, and a loaded machine can stretch frames).
 */
async function installPad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({
      pressed: false,
      touched: false,
      value: 0,
    }));
    const taps = new Array<number>(17).fill(0);
    const pad = {
      id: 'fake pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons,
    };
    const read = () => {
      buttons.forEach((button, i) => {
        const down = (taps[i] ?? 0) > 0;
        if (down) taps[i] = (taps[i] ?? 1) - 1;
        Object.assign(button, { pressed: down, value: down ? 1 : 0 });
      });
      return [pad];
    };
    Object.defineProperty(navigator, 'getGamepads', { value: read, configurable: true });
    window.__pad = {
      tap: (b) => {
        taps[b] = 1;
      },
    };
  });
}

/**
 * Lets a freshly mounted menu poll the pad once: what is held at its first poll is ignored until
 * released (so the press that opened it doesn't act again), and that is not what a test means.
 */
async function padReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  });
}

/** Taps a pad button, then waits a few frames for the menu to act on it. */
async function tapPad(page: Page, button: number): Promise<void> {
  await page.evaluate(async (b) => {
    window.__pad?.tap(b);
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
  }, button);
}

const PAD = { a: 0, b: 1, up: 12, down: 13, left: 14, right: 15 } as const;

test('the title starts a new game by keyboard alone; Continue says there are no saves', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await toTitle(page);

  const dial = page.getByRole('toolbar', { name: 'Radio dial' });
  for (const label of ['New Game', 'Continue', 'Load', 'Settings', 'Credits']) {
    await expect(dial.getByRole('button', { name: new RegExp(label) })).toBeVisible();
  }
  const cont = page.getByRole('button', { name: /Continue/ });
  await expect(cont).toBeDisabled();
  await expect(page.getByTestId('dial-menu')).toContainText('No saves yet');

  // The dial opens on New Game with focus; tuning onto Continue and choosing does nothing.
  await expect.poll(() => tuned(page)).toBe('new-game');
  await expect(page.getByRole('button', { name: /New Game/ })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => tuned(page)).toBe('continue');
  await expect(cont).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await flowState(page)).toBe('title');

  // The dial stops at its ends.
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => tuned(page)).toBe('credits');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => tuned(page)).toBe('new-game');

  await page.keyboard.press('Enter');
  await expect.poll(() => flowState(page)).toBe('loading');
  expect(consoleErrors).toEqual([]);
});

test('a gamepad tunes and chooses; Settings and Credits go and come back', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await installPad(page);
  await openGame(page, renderer, 'level=greybox');
  await toTitle(page);
  await expect.poll(() => tuned(page)).toBe('new-game');

  await padReady(page);
  await tapPad(page, PAD.right);
  await expect.poll(() => tuned(page)).toBe('continue');
  await tapPad(page, PAD.down);
  await expect.poll(() => tuned(page)).toBe('load');
  // A opens the slot list, which says there is nothing yet; B goes back to the dial, on Load.
  await tapPad(page, PAD.a);
  const slots = page.getByTestId('slot-list');
  await expect(slots).toBeVisible();
  await expect(slots).toContainText('No saves yet');
  await tapPad(page, PAD.b);
  await expect(slots).toBeHidden();
  await expect.poll(() => tuned(page)).toBe('load');

  await tapPad(page, PAD.right);
  await expect.poll(() => tuned(page)).toBe('settings');
  await tapPad(page, PAD.a);
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  expect(await flowState(page)).toBe('settings');
  await page.getByTestId('settings-screen').getByRole('button', { name: /Back/ }).click();
  await expect(page.getByTestId('title-screen')).toBeVisible();
  expect(await flowState(page)).toBe('title');

  // Credits by mouse: the roll shows the libraries and the assets; Esc comes back.
  await page.getByRole('button', { name: /Credits/ }).click();
  const credits = page.getByTestId('credits-screen');
  await expect(credits).toBeVisible();
  expect(await flowState(page)).toBe('credits');
  await expect(credits).toContainText('A game by Arunish Rajput');
  await expect(credits).toContainText('three.js');
  await expect(credits).toContainText('Mukta Bold');
  // P19.3: the version, the About, and the libraries' license texts, served beside the game.
  await expect(credits.getByTestId('credits-version')).toHaveText(
    /^Version \d+\.\d+\.\d+ \(build [0-9a-f]{7,}\)$/,
  );
  await expect(credits.getByTestId('credits-about')).toContainText('collects nothing');
  const licenses = credits.getByRole('link', { name: 'third-party-licenses.txt' });
  const href = await licenses.getAttribute('href');
  const response = await page.request.get(new URL(href ?? '', page.url()).href);
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('three 0.186.1\nLicense: MIT');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('title-screen')).toBeVisible();
  expect(await flowState(page)).toBe('title');

  // And by its Back button.
  await page.getByRole('button', { name: /Credits/ }).click();
  await page.getByTestId('credits-screen').getByRole('button', { name: 'Back' }).click();
  expect(await flowState(page)).toBe('title');
  expect(consoleErrors).toEqual([]);
});

test('with a save, Continue loads it and Load lists it with its chapter and time', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'a game loads twice; CI draws in software');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  expect(
    await page.evaluate(() => (window.__DS__ as unknown as Hook).save?.save('slot-2')),
  ).toMatchObject({ ok: true });
  // What the shrine will write with it (P12.4).
  await addMeta(page, 'slot-2', { chapter: 2, time: '23:40', place: 'The dhaba' });

  await page.reload();
  await toTitle(page);
  const cont = page.getByRole('button', { name: /Continue/ });
  await expect(cont).toBeEnabled();
  // The needle opens on Continue when there is something to continue.
  await expect.poll(() => tuned(page)).toBe('continue');

  await page.getByRole('button', { name: /Load/ }).click();
  const slots = page.getByTestId('slot-list');
  await expect(slots).toBeVisible();
  const card = slots.locator('[data-slot="slot-2"]');
  await expect(card).toContainText('Slot 2');
  await expect(card).toContainText('Night 2');
  await expect(card).toContainText('23:40');
  await expect(card).toContainText('The dhaba');
  await expect(card.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  await expect(card).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(slots).toBeHidden();

  await page.getByRole('button', { name: /Continue/ }).click();
  expect(await flowState(page)).toBe('loading');
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 30_000 : 5_000 }).toBe('playing');
  expect(consoleErrors).toEqual([]);
});

test('a damaged save in the list is set aside when chosen, and the title says so', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({
    timeout: LOAD_TIMEOUT_MS,
  });
  await putRaw(page, 'ds:save:slot-3', { not: 'a save' });
  await page.reload();
  await toTitle(page);
  // Nothing readable to continue.
  await expect(page.getByRole('button', { name: /Continue/ })).toBeDisabled();

  await page.getByRole('button', { name: /Load/ }).click();
  const card = page.getByTestId('slot-list').locator('[data-slot="slot-3"]');
  await expect(card).toContainText('Damaged save');
  await card.click();
  // The shell reads the slot, quarantines it and comes back to the title with a notice.
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('couldn’t be read');
  expect(await flowState(page)).toBe('title');
  await notice.getByRole('button', { name: 'OK' }).click();
  await expect(notice).toBeHidden();
  // Set aside, not deleted: the slot is empty now.
  await page.getByRole('button', { name: /Load/ }).click();
  await expect(page.getByTestId('slot-list')).toContainText('No saves yet');
  expect(consoleErrors).toEqual([]);
});
