/**
 * What each post effect costs (P8.1): `pnpm perf:post [--renderer webgpu|webgl]
 * [--quality high] [--weather rain] [--url http://localhost:5173] [--rounds 2] [--enable motionBlur]
 * [--at x,z,yawDeg,pitchDeg] [--time 22:30] [--features rain,particles]`
 * (`--enable` turns on effects that are off by default, so they're costed too; `--at` and `--time`
 * move the view, Night 3; `--features` also costs the rain and the ambient particles, P8.7).
 *
 * GPU timer queries can't say: WebGPU on Apple samples each pass's start before the pass it reads
 * has finished, so a chain of small post passes sums to several times the frame (50 ms of "GPU"
 * at a steady 100 fps), and WebGL's one-query-at-a-time timing lumps nested passes. Instead this
 * opens the game in new-headless Chromium with vsync and the frame-rate limit off, so frames run
 * as fast as the GPU allows, holds one view (the dhaba junction at 22:30 on Night 3, the torch
 * on, lightning held off), and times frames with every effect on, then with each one off: the
 * difference is what the effect costs. Run it with a dev or preview server up (`pnpm dev`) and
 * nothing else drawing. Writes `test-results/post-costs-<renderer>-<quality>.json`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({
  options: {
    renderer: { type: 'string', default: 'webgpu' },
    quality: { type: 'string', default: 'high' },
    weather: { type: 'string', default: 'rain' },
    url: { type: 'string', default: 'http://localhost:5173' },
    rounds: { type: 'string', default: '2' },
    enable: { type: 'string', default: '' },
    at: { type: 'string', default: '-784,-689,75,2' },
    time: { type: 'string', default: '22:30' },
    features: { type: 'string', default: '' },
    width: { type: 'string', default: '1920' },
    height: { type: 'string', default: '1080' },
  },
});
const rounds = Number(values.rounds);
const SETTLE_MS = 1500;
const MEASURE_MS = 3000;

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
const page = await browser.newPage({
  viewport: { width: Number(values.width), height: Number(values.height) },
  deviceScaleFactor: 1,
});
const errors: string[] = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));

try {
  const query = `renderer=${values.renderer}&quality=${values.quality}&level=world&spawn=dhaba&weather=${values.weather}`;
  await page.goto(`${values.url}/?${query}`);
  await page.getByRole('button', { name: 'Continue' }).click();
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: 120_000 });
  await begin.click();
  await page.waitForFunction(() => window.__DS__?.state().flow === 'playing', null, {
    timeout: 30_000,
  });
  // The game's own 60 fps cap (the frame rate setting, P18.5) off: frames as fast as they go.
  await page.evaluate(() =>
    (window.__DS__ as { frameLimit(fps: number | null): void } | undefined)?.frameLimit(null),
  );
  const enable = (values.enable ?? '').split(',').filter(Boolean);
  const [x = 0, z = 0, yawDeg = 0, pitchDeg = 0] = (values.at ?? '').split(',').map(Number);
  await page.evaluate(
    async ({ enable, x, z, yawDeg, pitchDeg, hhmm }) => {
      const ds = window.__DS__;
      if (!ds) throw new Error('no __DS__');
      for (const id of enable) ds.post.toggle(id, true);
      ds.time.night(3, hhmm);
      ds.time.scale(0);
      ds.lightning.suppress(true);
      ds.teleport([x, ds.terrain.heightAt(x, z), z], { yawDeg, pitchDeg });
      ds.input.press('flashlight');
      // Streaming and first-use compiles settle.
      await new Promise((r) => setTimeout(r, 6000));
    },
    { enable, x, z, yawDeg, pitchDeg, hhmm: values.time ?? '22:30' },
  );

  const features = (values.features ?? '')
    .split(',')
    .filter((f) => f === 'rain' || f === 'particles');
  const effects = [...(await page.evaluate(() => window.__DS__?.post.active() ?? [])), ...features];
  /** Mean frame time (ms) with `off` effects (and features) disabled and every other one on. */
  const measure = (off: readonly string[]): Promise<number> =>
    page.evaluate(
      async ({ off, all, settle, window: ms }) => {
        const ds = window.__DS__;
        if (!ds) throw new Error('no __DS__');
        for (const id of all) {
          if (id === 'rain') ds.rain.visible(!off.includes(id));
          else if (id === 'particles') ds.particles.visible(!off.includes(id));
          else ds.post.toggle(id, !off.includes(id));
        }
        await new Promise((r) => setTimeout(r, settle));
        ds.perfReset();
        await new Promise((r) => setTimeout(r, ms));
        return ds.perf().frameMs;
      },
      { off, all: effects, settle: SETTLE_MS, window: MEASURE_MS },
    );

  const samples: Record<string, number[]> = { all: [] };
  for (const id of effects) samples[id] = [];
  for (let round = 0; round < rounds; round++) {
    samples.all?.push(await measure([]));
    for (const id of effects) samples[id]?.push(await measure([id]));
  }
  await measure([]);
  const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  const base = mean(samples.all ?? []);
  const costs = Object.fromEntries(
    effects.map((id: string) => [id, Number((base - mean(samples[id] ?? [])).toFixed(2))]),
  );
  const perf = await page.evaluate(() => window.__DS__?.perf());
  const result = {
    renderer: values.renderer,
    quality: values.quality,
    weather: values.weather,
    viewport: `${values.width}x${values.height}`,
    frameMs: Number(base.toFixed(2)),
    costsMs: costs,
    samples,
    drawCalls: perf?.drawCalls,
    postDrawCalls: perf?.postDrawCalls,
    errors,
  };
  mkdirSync('test-results', { recursive: true });
  writeFileSync(
    `test-results/post-costs-${values.renderer}-${values.quality}.json`,
    `${JSON.stringify(result, null, 2)}\n`,
  );
  console.log(JSON.stringify({ ...result, samples: undefined }, null, 2));
} finally {
  await browser.close();
}
