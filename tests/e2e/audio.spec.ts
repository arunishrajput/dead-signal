import type { Page } from '@playwright/test';
import { expect, flowState, LOAD_TIMEOUT_MS, openGame, startGame, test } from './fixtures.ts';

const audioState = (page: Page) => page.evaluate(() => window.__DS__?.state().audio);

/** What the output tap saw (installed by `tapOutput`). */
type Probe = {
  /** Peak of each block the tap processed, in order, with markers where the context stopped or started. */
  blocks: (number | 'suspended' | 'running')[];
  /** |first sample| of the first block after each restart. */
  firstAfterResume: number[];
};

declare global {
  interface Window {
    __audioProbe?: Probe;
  }
}

/**
 * Taps the engine's final output (after the fade) with a script processor: a click is the output
 * stopping or starting mid-waveform, so what matters is the level of the last block before the
 * context suspends and of the first sample after it resumes.
 */
async function tapOutput(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    const { context, output } = ds.audio.engine;
    const probe: Probe = { blocks: [], firstAfterResume: [] };
    let restarted = false;
    const tap = context.createScriptProcessor(512, 1, 1);
    tap.onaudioprocess = (event) => {
      const data = event.inputBuffer.getChannelData(0);
      if (restarted) {
        probe.firstAfterResume.push(Math.abs(data[0] ?? 0));
        restarted = false;
      }
      let peak = 0;
      for (const x of data) peak = Math.max(peak, Math.abs(x));
      probe.blocks.push(peak);
    };
    context.addEventListener('statechange', () => {
      if (context.state === 'suspended') probe.blocks.push('suspended');
      if (context.state === 'running') {
        probe.blocks.push('running');
        restarted = true;
      }
    });
    output.connect(tap);
    // A script processor only runs when connected onward; it never writes its output (silence).
    tap.connect(context.destination);
    window.__audioProbe = probe;
  });
}

test('audio runs while playing and follows the volume settings', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await page.getByRole('button', { name: 'Continue' }).click();
  // Loading: the context exists but stays silent.
  await expect
    .poll(async () => (await audioState(page))?.active, { timeout: LOAD_TIMEOUT_MS })
    .toBe(false);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click();
  await expect.poll(async () => (await audioState(page))?.context).toBe('running');
  expect(await audioState(page)).toMatchObject({ active: true, unlocked: true });

  await page.evaluate(() => window.__DS__?.settings.update({ volume: { sfx: 0.5, master: 0.6 } }));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.engine.buses.sfx?.gain.value))
    .toBeCloseTo(0.5, 2);

  // A tone on the sfx bus reaches the output.
  await page.evaluate(() => window.__DS__?.audio.tone(true));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb))
    .toBeGreaterThan(-30);
  expect(consoleErrors).toEqual([]);
});

test('pause fades the output to silence before suspending, and resume fades back in', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await expect.poll(async () => (await audioState(page))?.context).toBe('running');
  await tapOutput(page);
  await page.evaluate(() => window.__DS__?.audio.tone(true));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb))
    .toBeGreaterThan(-30);

  for (let round = 0; round < 2; round++) {
    await page.keyboard.press('Escape');
    await expect.poll(() => flowState(page)).toBe('paused');
    await expect.poll(async () => (await audioState(page))?.context).toBe('suspended');
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect.poll(async () => (await audioState(page))?.context).toBe('running');
    // Let the fade-in finish and the tone play on.
    await expect
      .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb))
      .toBeGreaterThan(-30);
  }

  const probe = await page.evaluate(() => window.__audioProbe);
  if (!probe) throw new Error('no probe');
  const stops = probe.blocks.flatMap((b, i) => (b === 'suspended' ? [i] : []));
  expect(stops.length).toBe(2);
  for (const at of stops) {
    const before = probe.blocks.slice(0, at).filter((b): b is number => typeof b === 'number');
    // The tone was audible during play, and silent by the time the context stopped.
    expect(Math.max(...before)).toBeGreaterThan(0.05);
    expect(before.at(-1)).toBeLessThan(0.01);
  }
  expect(probe.firstAfterResume.length).toBe(2);
  for (const first of probe.firstAfterResume) expect(first).toBeLessThan(0.01);
  expect(consoleErrors).toEqual([]);
});
