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
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('music').peakDb))
    .toBeGreaterThan(-30);

  // The lullaby, then a line over it: music and ambience step back, and return after.
  await page.evaluate(() => window.__DS__?.music.pin('lullaby'));
  await expect.poll(async () => (await music(page))?.state).toBe('lullaby');
  expect((await music(page))?.ducks).toEqual({ music: 1, ambience: 1 });
  await page.evaluate(() => window.__DS__?.voice.play('line:test-backup'));
  await expect.poll(async () => (await music(page))?.ducks.music ?? 1).toBeLessThan(0.4);
  expect((await music(page))?.ducks.ambience).toBeLessThan(0.65);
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
  await page.evaluate(() => window.__DS__?.screenFx.set({ fear: 0.8 }));
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('dread');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('music').rmsDb), POLL)
    .toBeGreaterThan(-40);
  await page.evaluate(() => window.__DS__?.screenFx.set({ fear: 0 }));
  await expect.poll(async () => (await music(page))?.state, POLL).toBe('silence');
  expect(consoleErrors).toEqual([]);
});
