import { execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { PerfRecording } from './fixtures.ts';
import { expect, expectPlayer, flowState, LOAD_TIMEOUT_MS, openGame, test } from './fixtures.ts';

// The perf route v2 (BUILD_PLAN P4.9, P5.8): records the start of play, then flies the player
// along the highway from the junction, across the bazaar and up the ridge service road to the
// relay, at ground level and looking ahead, stopping to turn a full circle at the junction (the
// roadside furniture), beside the deodar grove (the densest trees) and in the meadow (the grass);
// it records every frame (frame time, scheduler phases, draw calls, triangles) and long animation
// frames into `test-results/perf.json` against the PRD §6.1 budgets of each quality tier asked
// for (`PERF_TIERS=low,medium,high,ultra`; High by default). Run it alone on an idle machine:
// `pnpm test:perf` (playwright.perf.config.ts: one worker, 1920×1080). Local only: CI renders on
// SwiftShader, where frame times mean nothing.

type Tier = 'low' | 'medium' | 'high' | 'ultra';

/** PRD §6.1, per tier. Draw calls differ per backend. */
const BUDGETS = {
  p95FrameMs: 18,
  hitchMs: 50,
  systemsMs: 4,
  streamingMs: 1.5,
  streamingCapMs: 2,
  drawCalls: {
    low: { webgpu: 150, webgl: 120 },
    medium: { webgpu: 250, webgl: 200 },
    high: { webgpu: 400, webgl: 300 },
    ultra: { webgpu: 600, webgl: 450 },
  },
  triangles: { low: 800_000, medium: 1_500_000, high: 2_500_000, ultra: 4_000_000 },
} as const;

/**
 * `PERF_WEATHER=storm` (any weather state) flies the route in that weather at 22:00 instead of
 * the schedule's dusk (P7.8: rain, lightning, fog and the particles at their heaviest).
 */
const WEATHER = process.env.PERF_WEATHER;

/**
 * `PERF_LEVEL=slice` flies the route in the vertical slice (P8.7, `?level=slice`): from 18:30 in a
 * drizzle, the walk's stages fire as the flight passes them (rain, the storm, the reveal's strike
 * and lamps dying), then on across the bazaar and up the ridge in the storm.
 */
const LEVEL = process.env.PERF_LEVEL === 'slice' ? 'slice' : 'world';

const TIERS = (process.env.PERF_TIERS ?? 'high')
  .split(',')
  .map((t) => t.trim())
  .filter((t): t is Tier => t in BUDGETS.triangles);

/** Where the flight stops to turn a full circle: near these points on the route. */
const STOPS: readonly (readonly [number, number])[] = [
  [-845, -712], // the junction
  [-110, -300], // beside the deodar grove round the mandir
  [100, 755], // the meadow at the relay
];
const SPIN_S = 6;

/** About three times the sprint speed (5.2 m/s): a margin over normal traversal for streaming. */
const FLY_MPS = 15;
/** The camera looks this far down the route, so turns are smooth. */
const LOOK_AHEAD_M = 20;
const ROADS = ['road:highway', 'road:ridge-service'] as const;
/** Between the two roads: the chowk. */
const BAZAAR: [number, number] = [0, 0];
const SAMPLE_MS = 1000;
/** How long the start recording runs after the player stands. */
const START_MS = 3000;
const OUT = 'test-results/perf.json';
/** Frames the flight may record: uncapped (P8.7) runs at 150–250 fps for ~4 minutes. */
const CAPACITY = process.env.PERF_UNCAPPED ? 120_000 : 36_000;

type RouteSample = { t: number; active: number; inFlight: number; held: boolean };
/** Chrome's `long-animation-frame` entry (not in TypeScript's DOM lib yet). */
type LoafEntry = PerformanceEntry & {
  blockingDuration: number;
  scripts: { invoker: string; sourceURL: string; sourceFunctionName: string; duration: number }[];
};
type LongFrame = {
  atS: number;
  durationMs: number;
  blockingMs: number;
  scripts: { invoker: string; source: string; durationMs: number }[];
};

for (const tier of TIERS) {
  test(`perf route: the highway, the bazaar and the ridge at ${tier}${WEATHER ? ` in ${WEATHER}` : ''}${LEVEL === 'slice' ? ' (the slice)' : ''}`, async ({
    page,
    renderer,
  }) => {
    test.skip(!!process.env.CI, 'perf budgets are measured on Dev hardware (CI has no GPU)');
    test.setTimeout(10 * 60_000);
    const weather = WEATHER ? `&weather=${WEATHER}&time=22:00` : '';
    await openGame(page, renderer, `level=${LEVEL}&quality=${tier}${weather}`);
    // The start, recorded on its own: the click on Click to begin and the first seconds of play,
    // where first-time shader compiles would show (a fresh browser profile has no shader cache).
    await page.getByRole('button', { name: 'Continue' }).click();
    const begin = page.getByRole('button', { name: /Click to begin/ });
    // Not part of the recording: a first load after shader changes compiles cold (P6.8: Ultra on
    // WebGL took over 30 s).
    await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
    await page.evaluate(() => window.__DS__?.perfRecord.start());
    await begin.click();
    await expect.poll(() => flowState(page)).toBe('playing');
    await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
    await page.waitForTimeout(START_MS);
    const start = await page.evaluate(() => window.__DS__?.perfRecord.stop());

    const route = await page.evaluate(
      ([roads, bazaar]) => {
        const ds = window.__DS__;
        if (!ds) return [];
        const [first, second] = roads.map((id) => ds.terrain.road(id) ?? []);
        return [...(first ?? []), bazaar, ...(second ?? [])];
      },
      [ROADS, BAZAAR] as const,
    );
    expect(route.length).toBeGreaterThan(100);

    const info = await page.evaluate(async () => {
      const ds = window.__DS__;
      const canvas = document.querySelector('canvas');
      let gpu = '';
      const gl = canvas?.getContext('webgl2');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      } else {
        const adapter = await navigator.gpu?.requestAdapter();
        gpu = adapter ? `${adapter.info.vendor} ${adapter.info.architecture}` : '';
      }
      return { canvas: ds?.renderer(), quality: ds?.quality.tier(), gpu };
    });

    // Fly: every animation frame, place the player on the route at FLY_MPS, facing ahead; at each
    // stop, stand and turn a full circle over SPIN_S.
    const lengthM = await page.evaluate(
      ([points, mps, lookAhead, hitchMs, stops, spinS, capacity]) => {
        const ds = window.__DS__;
        if (!ds) return 0;
        const s = [0];
        for (let i = 1; i < points.length; i++) {
          const [ax, az] = points[i - 1] ?? [0, 0];
          const [bx, bz] = points[i] ?? [0, 0];
          s.push((s[i - 1] ?? 0) + Math.hypot(bx - ax, bz - az));
        }
        const total = s[s.length - 1] ?? 0;
        // Each stop at the route's nearest point to it, in order along the route.
        const stopsAt = stops
          .map(([sx, sz]) => {
            let best = 0;
            let bestD = Number.POSITIVE_INFINITY;
            points.forEach(([px, pz], i) => {
              const dd = Math.hypot((px ?? 0) - sx, (pz ?? 0) - sz);
              if (dd < bestD) {
                bestD = dd;
                best = s[i] ?? 0;
              }
            });
            return best;
          })
          .sort((a, b) => a - b);
        let segment = 0;
        const at = (d: number): [number, number] => {
          while (segment < points.length - 2 && (s[segment + 1] ?? 0) < d) segment++;
          const [ax, az] = points[segment] ?? [0, 0];
          const [bx, bz] = points[segment + 1] ?? [0, 0];
          const span = (s[segment + 1] ?? 0) - (s[segment] ?? 0) || 1;
          const t = Math.min(1, Math.max(0, (d - (s[segment] ?? 0)) / span));
          return [ax + (bx - ax) * t, az + (bz - az) * t];
        };
        const flight = { done: false };
        (window as unknown as { __flight: typeof flight }).__flight = flight;
        const started = performance.now();
        // Long animation frames (Chrome's LoAF entries) say where a hitch went: our scripts, or
        // nothing attributable (GC, the browser).
        const longFrames: LongFrame[] = [];
        (window as unknown as { __longFrames: LongFrame[] }).__longFrames = longFrames;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as LoafEntry[]) {
            if (entry.duration <= hitchMs) continue;
            longFrames.push({
              atS: (entry.startTime - started) / 1000,
              durationMs: Math.round(entry.duration),
              blockingMs: Math.round(entry.blockingDuration),
              scripts: entry.scripts.map((script) => ({
                invoker: script.invoker,
                source: `${script.sourceURL.split('/').pop()}:${script.sourceFunctionName}`,
                durationMs: Math.round(script.duration),
              })),
            });
          }
        }).observe({ type: 'long-animation-frame' });
        ds.perfRecord.start(capacity);
        /** Time spent standing at stops, taken off the flight's clock. */
        let stoodS = 0;
        let next = 0;
        let spinFrom = -1;
        let spinYaw = 0;
        const spinAt: [number, number, number] = [0, 0, 0];
        const step = (): void => {
          const nowS = (performance.now() - started) / 1000;
          if (spinFrom >= 0) {
            const t = (nowS - spinFrom) / spinS;
            if (t < 1) {
              ds.teleport(spinAt, { yawDeg: spinYaw + t * 360, pitchDeg: 0 });
              requestAnimationFrame(step);
              return;
            }
            stoodS += spinS;
            spinFrom = -1;
          }
          const d = (nowS - stoodS) * mps;
          if (d >= total) {
            flight.done = true;
            return;
          }
          // Look-ahead first: `at` only walks forward.
          const keep = segment;
          const [lx, lz] = at(Math.min(total, d + lookAhead));
          segment = keep;
          const [x, z] = at(d);
          // Yaw 0 faces −z; positive turns left (toward −x).
          const yawDeg = (Math.atan2(-(lx - x), -(lz - z)) * 180) / Math.PI;
          const y = ds.terrain.heightAt(x, z) + 0.05;
          ds.teleport([x, y, z], { yawDeg, pitchDeg: 0 });
          if (next < stopsAt.length && d >= (stopsAt[next] ?? Number.POSITIVE_INFINITY)) {
            next++;
            spinFrom = nowS;
            spinYaw = yawDeg;
            spinAt[0] = x;
            spinAt[1] = y;
            spinAt[2] = z;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        return total;
      },
      [route, FLY_MPS, LOOK_AHEAD_M, BUDGETS.hitchMs, STOPS, SPIN_S, CAPACITY] as const,
    );

    // Meanwhile, once a second: how much of the world is up, what's in flight, and whether the
    // player had to wait for a collider (streaming fell behind).
    const samples: RouteSample[] = [];
    const t0 = Date.now();
    for (;;) {
      const sample = await page.evaluate(() => {
        const state = window.__DS__?.state();
        return {
          done: (window as unknown as { __flight?: { done: boolean } }).__flight?.done ?? true,
          active: state?.streaming?.chunks.active ?? 0,
          inFlight: state?.streaming?.inFlight ?? 0,
          held: state?.player?.held ?? false,
        };
      });
      samples.push({ t: (Date.now() - t0) / 1000, ...sample });
      if (sample.done) break;
      await page.waitForTimeout(SAMPLE_MS);
    }
    const run: PerfRecording | undefined = await page.evaluate(() =>
      window.__DS__?.perfRecord.stop(['streaming']),
    );
    const longFrames = await page.evaluate(
      () => (window as unknown as { __longFrames?: LongFrame[] }).__longFrames ?? [],
    );
    expect(run).toBeDefined();
    if (!run) return;

    const budgetDrawCalls = BUDGETS.drawCalls[tier][renderer];
    const budgetTriangles = BUDGETS.triangles[tier];
    const results = {
      renderer,
      date: new Date().toISOString(),
      commit: execSync('git rev-parse --short HEAD').toString().trim(),
      ...info,
      tier,
      weather: WEATHER ?? 'schedule',
      route: {
        roads: ROADS,
        lengthM: Math.round(lengthM),
        flyMps: FLY_MPS,
        stops: STOPS,
        spinS: SPIN_S,
      },
      budgets: { ...BUDGETS, drawCalls: budgetDrawCalls, triangles: budgetTriangles },
      start: start && {
        frames: start.frames,
        frameMs: start.frameMs,
        hitches: start.hitches,
        phases: start.phases,
        series: start.series,
      },
      summary: {
        frames: run.frames,
        durationS: run.durationS,
        truncated: run.truncated,
        frameMs: run.frameMs,
        framePairMs: run.framePairMs,
        hitches: run.hitches,
        systemsMs: run.systemsMs,
        phases: run.phases,
        drawCalls: run.drawCalls,
        triangles: run.triangles,
        heldSamples: samples.filter((s) => s.held).length,
        maxActiveChunks: Math.max(...samples.map((s) => s.active)),
      },
      longFrames,
      samples,
      series: run.series,
    };
    await writeResults(`${renderer}:${tier}${WEATHER ? `:${WEATHER}` : ''}`, results);
    test.info().annotations.push({
      type: 'perf-route',
      description: JSON.stringify({
        startMax: start?.frameMs.max,
        longFrames,
        frames: run.frames,
        p95: run.frameMs.p95,
        pairP95: run.framePairMs.p95,
        max: run.frameMs.max,
        hitches: run.hitches,
        systemsP95: run.systemsMs.p95,
        streamingP95: run.phases.streaming?.p95,
        streamingMax: run.phases.streaming?.max,
        drawCallsMax: run.drawCalls.max,
        trianglesMax: run.triangles.max,
      }),
    });

    expect(run.truncated).toBe(false);
    expect(start?.hitches).toBe(0);
    // `longFrames` (in perf.json and the annotation) says where a hitch went.
    expect(run.hitches).toBe(0);
    // On the paired frame times: raw ones jitter ±1.5 ms around the vsync interval (perf-recorder.ts).
    expect(run.framePairMs.p95).toBeLessThanOrEqual(BUDGETS.p95FrameMs);
    expect(run.systemsMs.p95).toBeLessThanOrEqual(BUDGETS.systemsMs);
    expect(run.phases.streaming?.p95 ?? 0).toBeLessThanOrEqual(BUDGETS.streamingMs);
    expect(run.phases.streaming?.max ?? 0).toBeLessThanOrEqual(BUDGETS.streamingCapMs);
    expect(run.drawCalls.max).toBeLessThanOrEqual(budgetDrawCalls);
    expect(run.triangles.max).toBeLessThanOrEqual(budgetTriangles);
    // Streaming kept ahead of a player three times faster than a sprint.
    expect(samples.filter((s) => s.held)).toEqual([]);
  });
}

/** `test-results/perf.json` holds one entry per renderer and tier from the latest run. */
async function writeResults(key: string, results: object): Promise<void> {
  await mkdir('test-results', { recursive: true });
  let all: Record<string, unknown> = {};
  try {
    all = JSON.parse(await readFile(OUT, 'utf8')) as Record<string, unknown>;
  } catch {
    // First renderer of this run.
  }
  all[key] = results;
  await writeFile(OUT, `${JSON.stringify(all, null, 1)}\n`);
}
