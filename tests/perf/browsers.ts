/**
 * The browser milestone check (P8.8): `pnpm perf:browsers [--url http://localhost:5173]`
 * opens the game in Playwright's WebKit (Safari's engine) and Firefox builds (and Chromium, for
 * comparison), lets each pick its renderer (`auto`: WebGPU where it's offered, else WebGL2), and
 * for the greybox and the vertical slice reports the backend and tier chosen, whether play
 * starts, frames per second, draw calls and console errors, with a screenshot each in
 * `test-results/browsers/`. Run it with a dev or preview server up (`pnpm dev`) and nothing else
 * drawing. `BROWSERS=webkit,firefox` picks some. Install the engines first: `pnpm exec playwright
 * install webkit firefox`. They are
 * close to Safari and Firefox, not the same: the owner confirms in the real ones (MANUAL_SETUP).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { BrowserType } from '@playwright/test';
import { chromium, firefox, webkit } from '@playwright/test';

const { values } = parseArgs({
  options: { url: { type: 'string', default: 'http://localhost:5173' } },
});
const OUT = 'test-results/browsers';
mkdirSync(OUT, { recursive: true });

const ENGINES: readonly (readonly [string, BrowserType, Record<string, unknown>])[] = [
  ['webkit', webkit, {}],
  ['firefox', firefox, {}],
  ['chromium', chromium, { channel: 'chromium' }],
];
const LEVELS = ['greybox', 'slice'] as const;

type Result = {
  engine: string;
  version: string;
  level: string;
  playing: boolean;
  backend?: string;
  tier?: string;
  fps?: number;
  drawCalls?: number;
  errors: string[];
  note?: string;
};

const only = process.env.BROWSERS?.split(',');
const results: Result[] = [];
for (const [name, type, options] of ENGINES) {
  if (only && !only.includes(name)) continue;
  let browser: Awaited<ReturnType<BrowserType['launch']>>;
  try {
    browser = await type.launch(options);
  } catch (error) {
    const note =
      String(error)
        .split('\n')
        .find((line) => line.includes('[err]')) ?? String(error);
    const failed: Result = {
      engine: name,
      version: '',
      level: '-',
      playing: false,
      errors: [],
      note: `launch failed: ${note.slice(0, 200)}`,
    };
    results.push(failed);
    console.log(JSON.stringify(failed));
    continue;
  }
  for (const level of LEVELS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 240));
    });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 240)));
    const result: Result = {
      engine: name,
      version: browser.version(),
      level,
      playing: false,
      errors,
    };
    try {
      await page.goto(`${values.url}/?level=${level}`);
      await page.getByRole('button', { name: 'Continue' }).click({ timeout: 30_000 });
      // The title (P12.5): its dial's New Game station.
      await page.getByRole('button', { name: /New Game/ }).click({ timeout: 30_000 });
      const begin = page.getByRole('button', { name: /Click to begin/ });
      await begin.waitFor({ timeout: 180_000 });
      await begin.click();
      await page.waitForFunction(() => window.__DS__?.state().flow === 'playing', null, {
        timeout: 30_000,
      });
      result.playing = true;
      await page.evaluate(async () => {
        window.__DS__?.perfReset();
        await new Promise((r) => setTimeout(r, 4000));
      });
      const info = await page.evaluate(() => {
        const ds = window.__DS__;
        const perf = ds?.perf();
        return {
          backend: ds?.renderer().backend,
          tier: ds?.quality.tier(),
          fps: perf ? Math.round(perf.fps) : undefined,
          drawCalls: perf?.drawCalls,
        };
      });
      Object.assign(result, info);
      await page.screenshot({ path: `${OUT}/${name}-${level}.png` });
    } catch (error) {
      result.note = String(error).split('\n')[0]?.slice(0, 240);
      await page.screenshot({ path: `${OUT}/${name}-${level}-failed.png` }).catch(() => {});
    }
    results.push(result);
    console.log(JSON.stringify(result));
    await page.close();
  }
  await browser.close();
}
writeFileSync(`${OUT}/results.json`, `${JSON.stringify(results, null, 2)}\n`);
