import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Voice lines, the radio and subtitles (BUILD_PLAN P9.7): a test line clean, then through the
// radio's AM chain (300–3400 Hz, static): the radio takes the highs away; subtitles show both,
// the radio one tagged. State and audio analysis only (CI draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 15_000 };
const state = (page: Page) => page.evaluate(() => window.__DS__?.state());

/**
 * Plays a line and, while it speaks, how far the voice bus's 5–9 kHz band sits under its
 * 500–2500 Hz band (dB, averaged over the loudest moments).
 */
async function playAndTilt(page: Page, lineId: string, radio: boolean): Promise<number> {
  return page.evaluate(
    async ([id, onRadio]) => {
      const ds = window.__DS__;
      if (!ds) throw new Error('no __DS__');
      ds.audio.spectrum('voice', 500, 2500); // prime the tap
      ds.voice.play(id, { radio: onRadio });
      const samples: { mid: number; high: number }[] = [];
      for (let i = 0; i < 40; i++) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        samples.push({
          mid: ds.audio.spectrum('voice', 500, 2500),
          high: ds.audio.spectrum('voice', 5000, 9000),
        });
      }
      const loud = Math.max(...samples.map((s) => s.mid));
      const speaking = samples.filter((s) => s.mid > loud - 6 && Number.isFinite(s.high));
      return speaking.reduce((sum, s) => sum + (s.high - s.mid), 0) / speaking.length;
    },
    [lineId, radio] as const,
  );
}

test('a test line plays clean and through the radio, with subtitles', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await state(page))?.radio?.on, POLL).toBe(false);
  const subtitles = page.getByTestId('subtitles');

  const clean = await playAndTilt(page, 'line:test-backup', false);
  await expect(subtitles).toContainText('A voice: Call for backup.');
  await expect(subtitles).not.toContainText('[radio]');
  // The subtitle goes once its cue ends.
  await expect(subtitles.locator('p')).toHaveCount(0, POLL);
  expect((await state(page))?.voice?.active).toEqual([]);

  const radio = await playAndTilt(page, 'line:test-backup', true);
  await expect(subtitles).toContainText('[radio]A voice: Call for backup.');
  expect((await state(page))?.radio?.on).toBe(true);
  await expect(subtitles.locator('p')).toHaveCount(0, POLL);
  // The set goes quiet again after the line's tail.
  await expect.poll(async () => (await state(page))?.radio?.on, POLL).toBe(false);

  test.info().annotations.push({
    type: 'high band under the voice band',
    description: `clean ${clean.toFixed(1)} dB, radio ${radio.toFixed(1)} dB`,
  });
  expect(radio).toBeLessThan(clean - 15);
  expect(consoleErrors).toEqual([]);
});

test('subtitles follow the settings: off hides them, size and backing apply', async ({
  page,
  renderer,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() =>
    window.__DS__?.settings.update({ subtitles: { size: 'large', background: false } }),
  );
  await page.evaluate(() => window.__DS__?.voice.play('line:test-hurry-up'));
  const subtitles = page.getByTestId('subtitles');
  await expect(subtitles).toContainText('Hurry up.');
  await expect(subtitles).toHaveClass(/large/);
  await expect(subtitles).not.toHaveClass(/backed/);
  await page.evaluate(() => window.__DS__?.settings.update({ subtitles: { enabled: false } }));
  await expect(subtitles).toHaveCount(0);
});

test('a voice-script line plays with its subtitle; with no recording yet, placeholder audio (P15.8b)', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  // Through the radio: the subtitle names her voice, tagged [radio], and goes when it ends.
  await page.evaluate(() => window.__DS__?.voice.play('line:n1-broadcast-intro', { radio: true }));
  const subtitles = page.getByTestId('subtitles');
  await expect(subtitles).toContainText('Sharda’s voice', POLL);
  await expect(subtitles).toContainText('Midnight Letters');
  await expect(subtitles).toContainText('radio');
  await expect(subtitles).not.toContainText('Midnight Letters', POLL);
  // Clean: the placeholder's blips sit at her register (~300 Hz); the debug spectrum averages dB
  // over bins, so it's read in a narrow band round the pitch.
  const loudest = await page.evaluate(async () => {
    const ds = window.__DS__;
    if (!ds) return Number.NEGATIVE_INFINITY;
    ds.audio.spectrum('voice', 250, 360); // prime the tap
    ds.voice.play('line:n3-broadcast-intro');
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      max = Math.max(max, ds.audio.spectrum('voice', 250, 360));
    }
    return max;
  });
  expect(loudest).toBeGreaterThan(-90);
  expect(consoleErrors).toEqual([]);
});
