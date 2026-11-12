import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Music and stingers (BUILD_PLAN P9.8): a scare event plays a stinger; music and ambience duck
// under a voice line and come back after it; fear brings the dread bed in. State and audio
// analysis only (CI draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 15_000 };
const music = (page: Page) => page.evaluate(() => window.__DS__?.state().music);

test('a scare plays a stinger; the music ducks under a voice line', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('silence');

  // A test scare: the event's stinger plays on the music bus (once its render has arrived).
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__DS__?.music.scare('scare:test'));
      return (await music(page))?.stingers ?? 0;
    }, POLL)
    .toBeGreaterThan(0);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('music').peakDb), POLL)
    .toBeGreaterThan(-30);

  // The lullaby, then a line over it: music and ambience step back, and return after.
  await page.evaluate(() => window.__DS__?.music.pin('lullaby'));
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('lullaby');
  expect((await music(page))?.ducks).toEqual({ music: 1, ambience: 1 });
  // Sampled in the page: the line is only ~0.9 s long.
  const ducks = await page.evaluate(async () => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    ds.voice.play('line:test-backup');
    let music = 1;
    let ambience = 1;
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const d = ds.state().music?.ducks;
      music = Math.min(music, d?.music ?? 1);
      ambience = Math.min(ambience, d?.ambience ?? 1);
    }
    return { music, ambience };
  });
  expect(ducks.music).toBeLessThan(0.4);
  expect(ducks.ambience).toBeLessThan(0.65);
  // The line ends ~0.9 s in: the duck releases.
  await expect.poll(async () => (await music(page))?.ducks.music ?? 0, POLL).toBeGreaterThan(0.95);
  expect(consoleErrors).toEqual([]);
});

test('fear brings in the dread bed, and it leaves when fear falls', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('silence');
  // The fear system drives the screen's fear (P14.1): pin the heart instead (0.8 → 156 BPM).
  await page.evaluate(() => window.__DS__?.fear.pin(156));
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('dread');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('music').rmsDb), POLL)
    .toBeGreaterThan(-40);
  await page.evaluate(() => window.__DS__?.fear.pin(60));
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('silence');
  expect(consoleErrors).toEqual([]);
});
