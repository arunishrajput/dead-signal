import type { Page } from '@playwright/test';
import {
  expect,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

const CI = !!process.env.CI;
/** CI's software-GL runner answers each evaluate in seconds: polls get a CI budget. */
const POLL = { timeout: CI ? 60_000 : 10_000 };
const audioState = (page: Page) => page.evaluate(() => window.__DS__?.state().audio);

declare global {
  interface Window {
    /** Every sample the output tap saw, block by block (`tapOutput`). */
    __audioTap?: Float32Array[];
  }
}

/**
 * Taps the engine's final output (after the fade) with a script processor, keeping every sample.
 * A click is the output stopping or starting mid-waveform: in the recording, a suspend shows as
 * the sound falling into a run of silence and a resume as it rising out of one.
 */
async function tapOutput(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    const { context, output } = ds.audio.engine;
    const blocks: Float32Array[] = [];
    const tap = context.createScriptProcessor(512, 1, 1);
    tap.onaudioprocess = (event) => {
      blocks.push(new Float32Array(event.inputBuffer.getChannelData(0)));
    };
    output.connect(tap);
    // A script processor only runs when connected onward; it never writes its output (silence).
    tap.connect(context.destination);
    window.__audioTap = blocks;
  });
}

/**
 * Every edge into and out of silence in the tap's recording (runs of exact zeros at least 256
 * samples long): the largest |sample| within 64 samples of the edge. A fade leaves it near zero;
 * a cut leaves the waveform's full level.
 */
const silenceEdges = (page: Page) =>
  page.evaluate(() => {
    const blocks = window.__audioTap ?? [];
    const total = blocks.reduce((n, b) => n + b.length, 0);
    const x = new Float32Array(total);
    let at = 0;
    for (const b of blocks) {
      x.set(b, at);
      at += b.length;
    }
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    const edges: { kind: 'in' | 'out'; level: number }[] = [];
    const near = (from: number, to: number): number => {
      let m = 0;
      for (let i = Math.max(0, from); i < Math.min(total, to); i++)
        m = Math.max(m, Math.abs(x[i] ?? 0));
      return m;
    };
    let i = 0;
    while (i < total) {
      if (x[i] !== 0) {
        i += 1;
        continue;
      }
      let j = i;
      while (j < total && x[j] === 0) j += 1;
      if (j - i >= 256) {
        if (i > 0) edges.push({ kind: 'in', level: near(i - 64, i) });
        if (j < total) edges.push({ kind: 'out', level: near(j, j + 64) });
      }
      i = j;
    }
    return { peak, edges };
  });

test('audio runs while playing and follows the volume settings', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'level=greybox');
  await newGame(page);
  // Loading: the context exists but stays silent.
  await expect
    .poll(async () => (await audioState(page))?.active, { timeout: LOAD_TIMEOUT_MS })
    .toBe(false);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click();
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await audioState(page))?.context, POLL).toBe('running');
  expect(await audioState(page)).toMatchObject({ active: true, unlocked: true });

  await page.evaluate(() => window.__DS__?.settings.update({ volume: { sfx: 0.5, master: 0.6 } }));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.engine.buses.sfx?.gain.value), POLL)
    .toBeCloseTo(0.5, 2);

  // A tone on the sfx bus reaches the output.
  await page.evaluate(() => window.__DS__?.audio.tone(true));
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb), POLL)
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
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await audioState(page))?.context, POLL).toBe('running');
  await tapOutput(page);
  const audible = () =>
    expect
      .poll(() => page.evaluate(() => window.__DS__?.audio.meter('output').peakDb), POLL)
      .toBeGreaterThan(-30);
  const contextIs = (state: string) =>
    expect.poll(async () => (await audioState(page))?.context, POLL).toBe(state);
  await page.evaluate(() => window.__DS__?.audio.tone(true));
  await audible();

  // The game's pause (Esc), then the window losing focus: both stop the output the same way.
  await page.keyboard.press('Escape');
  await expect.poll(() => flowState(page), POLL).toBe('paused');
  await contextIs('suspended');
  await page.getByRole('button', { name: 'Resume' }).click();
  await contextIs('running');
  await audible();

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await contextIs('suspended');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await contextIs('running');
  await audible();

  // The tap's blocks reach the main thread late under load: wait for the second rise.
  await expect
    .poll(async () => (await silenceEdges(page)).edges.filter((e) => e.kind === 'out').length, POLL)
    .toBeGreaterThanOrEqual(2);
  const { peak, edges } = await silenceEdges(page);
  test.info().annotations.push({
    type: 'edges',
    description: edges.map((e) => `${e.kind} ${e.level.toFixed(4)}`).join(', '),
  });
  // The tone sounded, it fell silent twice (pause, blur) and rose twice, and every edge was a fade.
  expect(peak).toBeGreaterThan(0.05);
  expect(edges.filter((e) => e.kind === 'in').length).toBeGreaterThanOrEqual(2);
  expect(edges.filter((e) => e.kind === 'out').length).toBeGreaterThanOrEqual(2);
  // Locally only: on CI the main thread draws in software and the tap's ScriptProcessor drops
  // blocks under load, so a recorded edge can read as a jump the output never made (P9; a retry at
  // 5a035a5, two failures at the P12 close). The edges are annotated above either way.
  if (!CI) for (const e of edges) expect(e.level, `${e.kind} edge`).toBeLessThan(0.03);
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

/**
 * {@link tilt} once it reads finite: a band the analyser hears as silence reads −∞ dB, and two of
 * them make NaN (seen twice on WebGL, at M15.1 and P19.1b; a rerun passed both times).
 */
const finiteTilt = async (page: Page): Promise<number> => {
  let value = Number.NaN;
  await expect
    .poll(async () => {
      value = await tilt(page);
      return Number.isFinite(value);
    }, POLL)
    .toBe(true);
  return value;
};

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
  await expect.poll(async () => (await audioState(page))?.context, POLL).toBe('running');

  // The greybox's dark room: a source in its middle, the listener west of its blind wall.
  await page.evaluate(() => {
    window.__DS__?.teleport([12.5, 0, -7.2], { yawDeg: -90 });
    window.__DS__?.spatial.testEmitter([17.2, 1.5, -7.2]);
  });
  await expect.poll(async () => (await testSource(page))?.occlusion, POLL).toBeGreaterThan(0.95);
  const blocked = await testSource(page);
  expect(blocked?.cutoffHz).toBeLessThan(1000);
  // Let the analyser's smoothing settle on the muffled sound.
  await page.waitForTimeout(400);
  const blockedTilt = await finiteTilt(page);

  // East of the room, facing its doorway: every ray passes through the opening.
  await page.evaluate(() => window.__DS__?.teleport([24, 0, -7.2], { yawDeg: 90 }));
  await expect.poll(async () => (await testSource(page))?.occlusion, POLL).toBeLessThan(0.05);
  expect((await testSource(page))?.cutoffHz).toBeGreaterThan(15_000);
  await page.waitForTimeout(400);
  const clearTilt = await finiteTilt(page);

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
  test.slow(CI, '45–60 s on CI’s software GL: past 60 s on a slow runner (P9 close)');
  await openGame(page, renderer, 'level=greybox&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect
    .poll(async () => (await page.evaluate(() => window.__DS__?.state().procedural))?.loaded, POLL)
    .toBe(true);
  const levels: Record<string, number> = { clear: await busLevel(page, 'ambience') };
  const intensity: Record<string, number> = { drizzle: 0.25, rain: 0.7, storm: 1 };
  for (const [id, rain] of Object.entries(intensity)) {
    await page.evaluate((w) => window.__DS__?.weather.override(w, 0), id);
    await expect
      .poll(async () => (await page.evaluate(() => window.__DS__?.state().procedural))?.rain, POLL)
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
