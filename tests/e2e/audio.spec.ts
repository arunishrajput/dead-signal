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

test('pause and blur fade the output to silence before suspending, and it fades back in', async ({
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

  const audible = () =>
    expect
      .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb))
      .toBeGreaterThan(-30);

  // The game's pause (Esc), then the window losing focus: both stop the output the same way.
  await page.keyboard.press('Escape');
  await expect.poll(() => flowState(page)).toBe('paused');
  await expect.poll(async () => (await audioState(page))?.context).toBe('suspended');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(async () => (await audioState(page))?.context).toBe('running');
  await audible();

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await audioState(page))?.context).toBe('suspended');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(async () => (await audioState(page))?.context).toBe('running');
  await audible();

  // The tap's blocks reach the main thread as events: wait for the one after the last restart.
  await expect
    .poll(() => page.evaluate(() => window.__audioProbe?.firstAfterResume.length))
    .toBe(2);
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
  for (const first of probe.firstAfterResume) expect(first).toBeLessThan(0.01);
  expect(consoleErrors).toEqual([]);
});

/** High band minus low band of the sfx bus (dB), averaged over a few reads: a muffled source tilts down. */
const tilt = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    let sum = 0;
    for (let i = 0; i < 5; i++) {
      sum += ds.spatial.spectrum(4000, 8000) - ds.spatial.spectrum(200, 400);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return sum / 5;
  });

const testSource = async (page: Page) =>
  (await page.evaluate(() => window.__DS__?.state().spatial))?.test ?? null;

test('an emitter behind a wall is muffled, and clear through a doorway', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await audioState(page))?.context).toBe('running');

  // The greybox's dark room: a source in its middle, the listener west of its blind wall.
  await page.evaluate(() => {
    window.__DS__?.teleport([12.5, 0, -7.2], { yawDeg: -90 });
    window.__DS__?.spatial.testEmitter([17.2, 1.5, -7.2]);
  });
  await expect.poll(async () => (await testSource(page))?.occlusion).toBeGreaterThan(0.95);
  const blocked = await testSource(page);
  expect(blocked?.cutoffHz).toBeLessThan(1000);
  // Let the analyser's smoothing settle on the muffled sound.
  await page.waitForTimeout(400);
  const blockedTilt = await tilt(page);

  // East of the room, facing its doorway: every ray passes through the opening.
  await page.evaluate(() => window.__DS__?.teleport([24, 0, -7.2], { yawDeg: 90 }));
  await expect.poll(async () => (await testSource(page))?.occlusion).toBeLessThan(0.05);
  expect((await testSource(page))?.cutoffHz).toBeGreaterThan(15_000);
  await page.waitForTimeout(400);
  const clearTilt = await tilt(page);

  test.info().annotations.push({
    type: 'tilt',
    description: `blocked ${blockedTilt.toFixed(1)} dB, clear ${clearTilt.toFixed(1)} dB`,
  });
  expect(clearTilt - blockedTilt).toBeGreaterThan(15);
  const spatial = await page.evaluate(() => window.__DS__?.state().spatial);
  expect(spatial?.emitters).toBe(1);
  expect(spatial?.listener[0]).toBeCloseTo(24, 0);
  expect(consoleErrors).toEqual([]);
});

/** A bus's mean RMS (dBFS) over a second of reads (the first read primes its meter). */
const busLevel = (page: Page, bus: string): Promise<number> =>
  page.evaluate(async (b) => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    ds.audio.meter(b);
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      sum += Math.max(-120, ds.audio.meter(b).rmsDb);
    }
    return sum / 10;
  }, bus);

test('the rain bed follows the weather’s intensity', async ({ page, renderer, consoleErrors }) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect
    .poll(async () => (await page.evaluate(() => window.__DS__?.state().procedural))?.loaded)
    .toBe(true);
  const levels: Record<string, number> = { clear: await busLevel(page, 'ambience') };
  const intensity: Record<string, number> = { drizzle: 0.25, rain: 0.7, storm: 1 };
  for (const [id, rain] of Object.entries(intensity)) {
    await page.evaluate((w) => window.__DS__?.weather.override(w, 0), id);
    await expect
      .poll(async () => (await page.evaluate(() => window.__DS__?.state().procedural))?.rain)
      .toBeCloseTo(rain, 1);
    // The worklet eases toward it (0.6 s time constant).
    await page.waitForTimeout(2000);
    levels[id] = await busLevel(page, 'ambience');
  }
  test.info().annotations.push({
    type: 'ambience dBFS',
    description: Object.entries(levels)
      .map(([k, v]) => `${k} ${v.toFixed(1)}`)
      .join(', '),
  });
  expect(levels.drizzle).toBeGreaterThan((levels.clear ?? 0) + 2);
  expect(levels.rain).toBeGreaterThan((levels.drizzle ?? 0) + 3);
  expect(levels.storm).toBeGreaterThan((levels.rain ?? 0) + 3);
  expect(consoleErrors).toEqual([]);
});
