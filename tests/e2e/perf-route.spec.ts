import { execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { PerfRecording } from './fixtures.ts';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  test,
} from './fixtures.ts';

// The perf route v4 (BUILD_PLAN P4.9, P5.8, P10.8): records the start of play, then flies the
// player from the spawn into Bhola Dhaba's lit hall and out, along the highway from the junction,
// across the chowk, past the tea stall and up the bazaar street, and up the ridge service road to
// the relay, at ground level and looking ahead, stopping to turn a full circle in the dhaba's hall
// (its lamps, the interior drawn), at the junction (the roadside furniture), on the highway past
// it (the look back at the dhaba), beside the deodar grove (the densest trees, the mandir) and in
// the meadow (the grass), slowly at the draw calls' three peak spots (PRD §6.1's budgets hold for
// any view a player can take), and to look into the tea stall (its lantern) for a few seconds; it
// records every frame (frame time, scheduler phases, draw calls,
// triangles), long animation frames and, ten times a second, where the draw calls were into
// `test-results/perf.json` against the PRD §6.1 budgets of each quality tier asked for
// (`PERF_TIERS=low,medium,high,ultra`; High by default). Run it alone on an idle machine:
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

type XZ = readonly [number, number];

/**
 * Off the roads (P10.8): from the spawn up the dhaba's aisle (between the counter and the tables,
 * clear of the verandah's stools) to the hall's middle and back out, rejoining the highway; and
 * from the chowk to the tea stall's front and back onto the line up the bazaar street (clear of
 * the awning's posts and benches).
 */
const DHABA_IN: readonly XZ[] = [
  [-851.4, -710],
  [-851.4, -697.5],
  [-851.4, -710],
];
/** The highway's first point this far from the spawn is where the flight rejoins it. */
const DHABA_REJOIN_M = 12;
const TEA_STALL: readonly XZ[] = [
  [-1.6, 6],
  [1.6, 9],
];

/**
 * Where the flight stops: near these points on the route (the nearest route point). A stop turns
 * a full circle over `SPIN_S` (`slow`: `SLOW_SPIN_S`, a player's free look at a peak spot, flown
 * in: teleporting there under-reads by about 12 draws), or with `look` faces `toward` and sways
 * `sweepDeg` either side over `LOOK_S`.
 */
type Stop = {
  readonly at: XZ;
  readonly slow?: boolean;
  readonly look?: { readonly toward: XZ; readonly sweepDeg: number };
};
const STOPS: readonly Stop[] = [
  { at: [-851.4, -697.5], slow: true }, // in the dhaba's hall
  { at: [-845, -712] }, // the junction
  { at: [-746, -698], slow: true }, // on the highway, the look back at the dhaba
  { at: [-110, -300], slow: true }, // beside the deodar grove round the mandir
  { at: [-1.6, 6], look: { toward: [-4.8, 12], sweepDeg: 30 } }, // into the tea stall
  { at: [100, 755] }, // the meadow at the relay
];
const SPIN_S = 6;
const SLOW_SPIN_S = 14;
const LOOK_S = 4;
/** Named places, for saying where the draw-call peaks were. */
const PLACES: readonly { readonly name: string; readonly at: XZ }[] = [
  { name: 'dhaba hall', at: [-852, -698] },
  { name: 'dhaba junction', at: [-845, -712] },
  { name: 'highway past the dhaba', at: [-746, -698] },
  { name: 'highway', at: [-600, -540] },
  { name: 'deodar grove', at: [-110, -300] },
  { name: 'mandir', at: [-160, -260] },
  { name: 'highway (bus stand)', at: [40, -60] },
  { name: 'chowk', at: [0, 0] },
  { name: 'tea stall', at: [-1.6, 6] },
  { name: 'bazaar street', at: [5, 30] },
  { name: 'ridge road', at: [100, 280] },
  { name: 'relay meadow', at: [100, 755] },
];
/** Draw calls are sampled every this many animation frames (`perf()` sorts its window). */
const DRAW_SAMPLE_FRAMES = 6;
/** Peaks closer than this along the route count as one place. */
const PEAK_SPACING_M = 40;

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
/** A draw-call sample on the flight: route distance, position, yaw, scene-pass draw calls. */
type DrawSample = { d: number; x: number; z: number; yawDeg: number; draws: number };
type DrawPeak = DrawSample & { place: string; placeM: number };
/** The fields kept from `__DS__.buildings.stats()` (not in the fixtures' hook type). */
type PoiBuildStats = {
  poi: string;
  tier: string;
  built: boolean;
  slices: number;
  maxSliceMs: number;
  maxStepMs: number;
  maxStepAt: number;
  steps: number;
  playSliceMaxMs: number;
  activateMs: number;
  triangles: number;
  draws: number;
};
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
    await newGame(page);
    const begin = page.getByRole('button', { name: /Click to begin/ });
    // Not part of the recording: a first load after shader changes compiles cold (P6.8: Ultra on
    // WebGL took over 30 s).
    await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
    await page.evaluate(() => window.__DS__?.perfRecord.start());
    await begin.click();
    await expect.poll(() => flowState(page)).toBe('playing');
    await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
    // Uncapped: the game's own 60 fps cap (the frame rate setting, P18.5) off too.
    if (process.env.PERF_UNCAPPED) await page.evaluate(() => window.__DS__?.frameLimit(null));
    await page.waitForTimeout(START_MS);
    const start = await page.evaluate(() => window.__DS__?.perfRecord.stop());

    const route = await page.evaluate(
      ([roads, bazaar, dhaba, rejoinM, tea]) => {
        const ds = window.__DS__;
        if (!ds) return [];
        const [first = [], second = []] = roads.map((id) => ds.terrain.road(id) ?? []);
        const [sx, sz] = first[0] ?? [0, 0];
        const rejoin = first.findIndex(([x, z]) => Math.hypot(x - sx, z - sz) >= rejoinM);
        return [
          ...first.slice(0, 1),
          ...dhaba,
          ...first.slice(Math.max(1, rejoin)),
          bazaar,
          ...tea,
          ...second,
        ] as [number, number][];
      },
      [ROADS, BAZAAR, DHABA_IN, DHABA_REJOIN_M, TEA_STALL] as const,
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
      ([points, mps, lookAhead, hitchMs, stops, spinS, slowSpinS, lookS, capacity, drawEvery]) => {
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
          .map((stop) => {
            const [sx, sz] = stop.at;
            let best = 0;
            let bestD = Number.POSITIVE_INFINITY;
            points.forEach(([px, pz], i) => {
              const dd = Math.hypot((px ?? 0) - sx, (pz ?? 0) - sz);
              if (dd < bestD) {
                bestD = dd;
                best = s[i] ?? 0;
              }
            });
            return { d: best, slow: stop.slow ?? false, look: stop.look ?? null };
          })
          .sort((a, b) => a.d - b.d);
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
        // Every `drawEvery` frames: where the flight is and the last frame's scene-pass draws.
        const draws = new Float32Array(Math.ceil(capacity / drawEvery) * 5);
        let drawCount = 0;
        let frameNo = 0;
        const flightDraws = { draws, count: () => drawCount };
        (window as unknown as { __flightDraws: typeof flightDraws }).__flightDraws = flightDraws;
        // Every frame: the most draws any frame took, and where and when (a one-frame spike
        // between samples shows in the recording's max but not in the samples).
        const drawMax = { draws: 0, d: 0, x: 0, z: 0, yawDeg: 0, atS: 0 };
        (window as unknown as { __drawMax: typeof drawMax }).__drawMax = drawMax;
        ds.perfRecord.start(capacity);
        /** Time spent standing at stops, taken off the flight's clock. */
        let stoodS = 0;
        let next = 0;
        let stopFrom = -1;
        let stopS: number = spinS;
        let stopYaw = 0;
        let stopSweep = 0;
        let spinning = true;
        let lastYaw = 0;
        let lastD = 0;
        const stopAt: [number, number, number] = [0, 0, 0];
        const sample = (yawDeg: number): void => {
          const frameDraws = ds.perf().drawCalls;
          if (frameDraws > drawMax.draws) {
            drawMax.draws = frameDraws;
            drawMax.d = lastD;
            drawMax.x = stopAt[0];
            drawMax.z = stopAt[2];
            drawMax.yawDeg = yawDeg;
            drawMax.atS = (performance.now() - started) / 1000;
          }
          if (++frameNo % drawEvery !== 0 || (drawCount + 1) * 5 > draws.length) return;
          const o = drawCount * 5;
          draws[o] = lastD;
          draws[o + 1] = stopAt[0];
          draws[o + 2] = stopAt[2];
          draws[o + 3] = yawDeg;
          draws[o + 4] = frameDraws;
          drawCount++;
        };
        const step = (): void => {
          const nowS = (performance.now() - started) / 1000;
          if (stopFrom >= 0) {
            const t = (nowS - stopFrom) / stopS;
            if (t < 1) {
              const yawDeg = spinning
                ? stopYaw + t * 360
                : stopYaw + stopSweep * Math.sin(t * 2 * Math.PI);
              ds.teleport(stopAt, { yawDeg, pitchDeg: 0 });
              sample(yawDeg);
              requestAnimationFrame(step);
              return;
            }
            stoodS += stopS;
            stopFrom = -1;
          }
          const d = (nowS - stoodS) * mps;
          if (d >= total) {
            flight.done = true;
            return;
          }
          // Look-ahead first (`at` only walks forward), no further than the next stop, so the
          // flight arrives facing it; within a metre of it, the last heading holds.
          const keep = segment;
          const ahead = Math.min(total, d + lookAhead, stopsAt[next]?.d ?? total);
          const [lx, lz] = at(ahead);
          segment = keep;
          const [x, z] = at(d);
          // Yaw 0 faces −z; positive turns left (toward −x).
          const yawDeg =
            Math.hypot(lx - x, lz - z) > 1
              ? (Math.atan2(-(lx - x), -(lz - z)) * 180) / Math.PI
              : lastYaw;
          lastYaw = yawDeg;
          lastD = d;
          const y = ds.terrain.heightAt(x, z) + 0.05;
          ds.teleport([x, y, z], { yawDeg, pitchDeg: 0 });
          stopAt[0] = x;
          stopAt[1] = y;
          stopAt[2] = z;
          sample(yawDeg);
          const stop = stopsAt[next];
          if (stop && d >= stop.d) {
            next++;
            stopFrom = nowS;
            spinning = stop.look === null;
            stopS = spinning ? (stop.slow ? slowSpinS : spinS) : lookS;
            stopSweep = stop.look?.sweepDeg ?? 0;
            stopYaw = stop.look
              ? (Math.atan2(-(stop.look.toward[0] - x), -(stop.look.toward[1] - z)) * 180) / Math.PI
              : yawDeg;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        return total;
      },
      [
        route,
        FLY_MPS,
        LOOK_AHEAD_M,
        BUDGETS.hitchMs,
        STOPS,
        SPIN_S,
        SLOW_SPIN_S,
        LOOK_S,
        CAPACITY,
        DRAW_SAMPLE_FRAMES,
      ] as const,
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
    const drawSamples: DrawSample[] = await page.evaluate(() => {
      const f = (window as unknown as { __flightDraws?: { draws: Float32Array; count(): number } })
        .__flightDraws;
      if (!f) return [];
      return Array.from({ length: f.count() }, (_, i) => ({
        d: Math.round(f.draws[i * 5] ?? 0),
        x: Math.round((f.draws[i * 5 + 1] ?? 0) * 10) / 10,
        z: Math.round((f.draws[i * 5 + 2] ?? 0) * 10) / 10,
        yawDeg: Math.round(f.draws[i * 5 + 3] ?? 0),
        draws: f.draws[i * 5 + 4] ?? 0,
      }));
    });
    const drawPeaks = peaks(drawSamples);
    const drawMaxRaw = await page.evaluate(
      () =>
        (
          window as unknown as {
            __drawMax?: {
              draws: number;
              d: number;
              x: number;
              z: number;
              yawDeg: number;
              atS: number;
            };
          }
        ).__drawMax ?? null,
    );
    const drawMax = drawMaxRaw && {
      draws: drawMaxRaw.draws,
      d: Math.round(drawMaxRaw.d),
      x: Math.round(drawMaxRaw.x * 10) / 10,
      z: Math.round(drawMaxRaw.z * 10) / 10,
      yawDeg: Math.round(drawMaxRaw.yawDeg),
      atS: Math.round(drawMaxRaw.atS * 10) / 10,
      ...nearestPlace(drawMaxRaw.x, drawMaxRaw.z),
    };
    // Which build's slice or step cost the most in play (`streaming` holds the POIs' builds too).
    const pois: PoiBuildStats[] = await page.evaluate(() => {
      const hook = window.__DS__ as unknown as
        | { buildings?: { stats(): PoiBuildStats[] } }
        | undefined;
      return (hook?.buildings?.stats() ?? []).map((p) => ({
        poi: p.poi,
        tier: p.tier,
        built: p.built,
        slices: p.slices,
        maxSliceMs: p.maxSliceMs,
        maxStepMs: p.maxStepMs,
        maxStepAt: p.maxStepAt,
        steps: p.steps,
        playSliceMaxMs: p.playSliceMaxMs,
        activateMs: p.activateMs,
        triangles: p.triangles,
        draws: p.draws,
      }));
    });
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
        version: 4,
        roads: ROADS,
        detours: { dhaba: DHABA_IN, teaStall: TEA_STALL },
        lengthM: Math.round(lengthM),
        flyMps: FLY_MPS,
        stops: STOPS,
        spinS: SPIN_S,
        slowSpinS: SLOW_SPIN_S,
        lookS: LOOK_S,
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
      drawMax,
      drawPeaks,
      drawsByPlace: byPlace(drawSamples),
      pois,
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
        drawMax:
          drawMax && `${drawMax.draws} ${drawMax.place} (${drawMax.placeM} m) at ${drawMax.atS} s`,
        drawPeaks: drawPeaks.map((p) => `${p.draws} ${p.place} (${p.placeM} m) yaw ${p.yawDeg}`),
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

/** The nearest named place to a point, and how far it is. */
function nearestPlace(x: number, z: number): { place: string; placeM: number } {
  let place = '';
  let placeM = Number.POSITIVE_INFINITY;
  for (const p of PLACES) {
    const m = Math.hypot(x - p.at[0], z - p.at[1]);
    if (m < placeM) {
      placeM = m;
      place = p.name;
    }
  }
  return { place, placeM: Math.round(placeM) };
}

/** The five highest draw-call samples at least `PEAK_SPACING_M` apart along the route. */
function peaks(samples: readonly DrawSample[]): DrawPeak[] {
  const out: DrawPeak[] = [];
  for (const s of [...samples].sort((a, b) => b.draws - a.draws)) {
    if (out.some((p) => Math.abs(p.d - s.d) < PEAK_SPACING_M)) continue;
    out.push({ ...s, ...nearestPlace(s.x, s.z) });
    if (out.length === 5) break;
  }
  return out;
}

/** The highest sampled draw calls by nearest named place. */
function byPlace(samples: readonly DrawSample[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of samples) {
    const { place } = nearestPlace(s.x, s.z);
    out[place] = Math.max(out[place] ?? 0, s.draws);
  }
  return out;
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
