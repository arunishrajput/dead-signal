import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The documents reader (P11.6): three papers filed in the letters folder, opened from it; the
// Hindi letter reads in Devanagari in its own face (Kalam, loaded from our @font-face rules), the
// toggle puts the English in its place and back; a pad's nav chooses, opens, switches and goes
// back; the debug close shuts it. State and DOM only, so it runs on CI's software GL too.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

const LETTER = 'doc:sharda-to-bhola';
const CIRCULAR = 'doc:monitoring-circular-1008';
const CUTTING = 'doc:darpan-kalaghat-emptied';
const DEVANAGARI = /[ऀ-ॿ]/;

type Hook = {
  inventory?: { addLetter(id: string): void };
  overlay?: {
    open(id: string, subject?: string | null): void;
    close(): void;
    nav(dir: string): void;
  };
};
type OverlayState = { open: string | null; subject: string | null; from: string | null };

const overlay = (page: Page): Promise<OverlayState | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { overlay?: OverlayState } | undefined)?.overlay,
  );

/** True once `family` at `weight` has a loaded face and `document.fonts.check` agrees for `text`. */
const faceReady = (page: Page, family: string, weight: number, text: string): Promise<boolean> =>
  page.evaluate(
    async ([f, w, t]) => {
      await document.fonts.ready;
      const loaded = [...document.fonts].some(
        (face) =>
          face.family.replace(/"/g, '') === f &&
          String(face.weight) === String(w) &&
          face.status === 'loaded',
      );
      return loaded && document.fonts.check(`${w} 20px "${f}"`, t);
    },
    [family, weight, text] as const,
  );

test('the letters folder and the reader: both scripts, keys, a pad', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);

  await page.evaluate(
    (ids) => {
      const ds = window.__DS__ as unknown as Hook;
      for (const id of ids) ds.inventory?.addLetter(id);
      ds.overlay?.open('document', null);
    },
    [LETTER, CIRCULAR, CUTTING],
  );

  // The folder lists the three, in the order they were filed.
  const folder = page.getByTestId('letters-folder');
  await expect(folder).toBeVisible({ timeout: STATE_MS });
  const entries = page.getByTestId('letter-entry');
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(0)).toContainText('Sharda’s letter to Bhola');
  await expect(entries.nth(1)).toContainText('Circular: the carrier on 1008 kHz');
  await expect(entries.nth(2)).toContainText('Kalaghat emptied overnight after landslides');
  const t0 = await page.evaluate(() => window.__DS__?.state().time?.minutes);

  // The Hindi letter: Devanagari, in Kalam.
  await entries.nth(0).click();
  const sheet = page.getByTestId('document-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-style', 'handwritten');
  await expect(sheet).toHaveAttribute('data-script', 'hi');
  await expect(sheet).toHaveAttribute('lang', 'hi');
  expect(await sheet.textContent()).toMatch(DEVANAGARI);
  expect((await overlay(page))?.subject).toBe(LETTER);
  await expect.poll(() => faceReady(page, 'Kalam', 400, 'भोला'), { timeout: STATE_MS }).toBe(true);

  // The toggle puts the English in its place; L brings the Hindi back.
  await page.getByRole('button', { name: 'Show in English' }).click();
  await expect(sheet).toHaveAttribute('data-script', 'en');
  await expect(sheet).toContainText('Bhola Dajyu');
  expect(await sheet.textContent()).not.toMatch(DEVANAGARI);
  await page.keyboard.press('l');
  await expect(sheet).toHaveAttribute('data-script', 'hi');

  // Back to the folder, on the slip it left.
  await page.getByRole('button', { name: 'Back to the letters' }).click();
  await expect(folder).toBeVisible();
  await expect(entries.nth(0)).toHaveAttribute('aria-current', 'true');
  expect((await overlay(page))?.subject).toBeNull();

  // A pad: down chooses the circular, A reads it (typed, in English first), X switches to its
  // Hindi (Glegoo's Devanagari), B goes back.
  const nav = (dir: string): Promise<void> =>
    page.evaluate((d) => (window.__DS__ as unknown as Hook).overlay?.nav(d), dir);
  await nav('down');
  await expect(entries.nth(1)).toHaveAttribute('aria-current', 'true');
  await nav('confirm');
  await expect(sheet).toHaveAttribute('data-style', 'typed');
  await expect(sheet).toHaveAttribute('data-script', 'en');
  await nav('alt');
  await expect(sheet).toHaveAttribute('data-script', 'hi');
  await expect
    .poll(() => faceReady(page, 'Glegoo', 400, 'परिपत्र'), { timeout: STATE_MS })
    .toBe(true);
  await nav('back');
  await expect(folder).toBeVisible();

  // The world waited underneath; the debug close shuts the reader.
  expect(await page.evaluate(() => window.__DS__?.state().time?.minutes)).toBe(t0);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).overlay?.close());
  await expect(page.getByTestId('document-reader')).toHaveCount(0);
  expect((await overlay(page))?.open).toBeNull();
  expect(consoleErrors).toEqual([]);
});

test('a paper in the world: read, filed in the letters folder and open in the reader', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  // The station's circular lies by the PCO booth's phone (P11.6's wiring).
  const PAPER = 'poi:dhaba/item:circular';
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) =>
            (window.__DS__ as unknown as { interaction?: { ids(): string[] } }).interaction
              ?.ids()
              .includes(id) ?? false,
          PAPER,
        ),
      { timeout: CI ? 90_000 : 20_000 },
    )
    .toBe(true);
  await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as { interaction?: { use(id: string): boolean } }).interaction?.use(
        id,
      ),
    PAPER,
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window.__DS__?.state() as unknown as {
                overlay?: { open: string | null; subject: string | null };
              }
            )?.overlay,
        ),
      { timeout: CI ? 90_000 : 20_000 },
    )
    .toEqual({ open: 'document', subject: 'doc:monitoring-circular-1008', from: null });
  const letters = await page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { inventory?: { letters: number } })?.inventory
        ?.letters,
  );
  expect(letters).toBe(1);
  expect(consoleErrors).toEqual([]);
});
