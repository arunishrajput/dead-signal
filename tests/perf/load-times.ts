/**
 * Load times against PRD §6.2 (P18.3): `pnpm perf:load [--url http://localhost:4173]
 * [--renderers webgpu,webgl] [--quality high] [--mbps 50] [--runs 1]`.
 *
 * For each renderer, a fresh browser profile (cold: no HTTP cache, no GPU shader cache) with the
 * network throttled to `--mbps` (the PRD's 50 Mbps) loads the page and times the boot screen's
 * Continue (time to title), then New Game to Click to begin (title to playable); then the same
 * profile again (warm). Targets: title ≤ 5 s cold; playable ≤ 15 s cold, ≤ 6 s warm. Also the
 * bytes transferred before Click to begin. Run it against a production build (`pnpm build &&
 * pnpm preview`) with nothing else drawing. Writes `test-results/load-times.json`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { BrowserContext, Page } from '@playwright/test';
import { chromium } from '@playwright/test';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4173' },
    renderers: { type: 'string', default: 'webgpu,webgl' },
    quality: { type: 'string', default: 'high' },
    mbps: { type: 'string', default: '50' },
    runs: { type: 'string', default: '1' },
  },
});
const TARGETS = { titleColdS: 5, playableColdS: 15, playableWarmS: 6 } as const;
const TIMEOUT_MS = 240_000;

type Timing = {
  renderer: string;
  run: number;
  cache: 'cold' | 'warm';
  titleS: number;
  playableS: number;
  transferredMb: number;
  /** Each loading step's User Timing mark (`load:<step>`), s after `load:start` (New Game). */
  steps: Record<string, number>;
  /** The five longest animation frames after New Game: when (s) and how long (ms). */
  longFrames: { atS: number; ms: number }[];
  errors: string[];
};

async function throttle(context: BrowserContext, page: Page, mbps: number): Promise<void> {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 20,
    downloadThroughput: (mbps * 1_000_000) / 8,
    uploadThroughput: (10 * 1_000_000) / 8,
  });
}

async function measure(
  profile: string,
  renderer: string,
  run: number,
  cache: 'cold' | 'warm',
): Promise<Timing> {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 1920, height: 1080 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  let bytes = 0;
  page.on('response', (r) => {
    const length = Number(r.headers()['content-length'] ?? 0);
    if (Number.isFinite(length)) bytes += length;
  });
  await throttle(context, page, Number(values.mbps));
  const t0 = Date.now();
  await page.goto(`${values.url}/?renderer=${renderer}&quality=${values.quality}`);
  const cont = page.getByRole('button', { name: /^\s*Continue/ });
  await cont.waitFor({ timeout: TIMEOUT_MS });
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('button')].some(
        (b) => /^\s*Continue/.test(b.textContent ?? '') && !b.disabled,
      ),
    null,
    { timeout: TIMEOUT_MS },
  );
  const titleS = (Date.now() - t0) / 1000;
  await cont.click();
  const t1 = Date.now();
  await page.getByRole('button', { name: /New Game/ }).click({ timeout: TIMEOUT_MS });
  await page.getByRole('button', { name: /Click to begin/ }).waitFor({ timeout: TIMEOUT_MS });
  const playableS = (Date.now() - t1) / 1000;
  const { steps, longFrames } = await page.evaluate(async () => {
    const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('load:'));
    const start = marks.find((m) => m.name === 'load:start')?.startTime ?? 0;
    const out: Record<string, number> = {};
    for (const m of marks) {
      const name = m.name.slice('load:'.length);
      if (name !== 'start' && !(name in out)) {
        out[name] = Math.round((m.startTime - start) / 100) / 10;
      }
    }
    // The longest frames since New Game (the loading screen frozen on a build or a link).
    const frames = await new Promise<PerformanceEntry[]>((resolve) => {
      const seen: PerformanceEntry[] = [];
      const observer = new PerformanceObserver((list) => seen.push(...list.getEntries()));
      observer.observe({ type: 'long-animation-frame', buffered: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(seen);
      }, 100);
    });
    const long = frames
      .filter((f) => f.startTime >= start)
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 5)
      .map((f) => ({
        atS: Math.round((f.startTime - start) / 100) / 10,
        ms: Math.round(f.duration),
      }));
    return { steps: out, longFrames: long };
  });
  await context.close();
  return {
    renderer,
    run,
    cache,
    titleS: Math.round(titleS * 10) / 10,
    playableS: Math.round(playableS * 10) / 10,
    transferredMb: Math.round((bytes / 1e6) * 10) / 10,
    steps,
    longFrames,
    errors,
  };
}

const results: Timing[] = [];
for (const renderer of values.renderers.split(',')) {
  for (let run = 1; run <= Number(values.runs); run++) {
    const profile = mkdtempSync(join(tmpdir(), 'ds-load-'));
    try {
      for (const cache of ['cold', 'warm'] as const) {
        const t = await measure(profile, renderer, run, cache);
        results.push(t);
        console.log(
          `${renderer} ${cache} run ${run}: title ${t.titleS} s, playable ${t.playableS} s, ` +
            `${t.transferredMb} MB, ${t.errors.length} errors\n  steps (s after New Game): ` +
            Object.entries(t.steps)
              .map(([step, s]) => `${step} ${s}`)
              .join(' · ') +
            `\n  longest frames: ${t.longFrames.map((f) => `${f.ms} ms at ${f.atS} s`).join(', ')}`,
        );
      }
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  }
}
mkdirSync('test-results', { recursive: true });
writeFileSync(
  'test-results/load-times.json',
  `${JSON.stringify({ date: new Date().toISOString(), ...values, targets: TARGETS, results }, null, 1)}\n`,
);
