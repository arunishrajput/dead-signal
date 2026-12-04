import { execSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  test,
} from './fixtures.ts';

// The memory soak (P18.2, PRD §6.3, `pnpm test:soak`): flies laps of the valley for
// `SOAK_MINUTES` (30 by default) at three times a sprint, out along the highway from the dhaba to
// the chowk, up the ridge service road to the relay and back, out the ghat road and back, up the
// haveli drive and back, and home along the highway; every POI on the way streams in and out on
// each lap. The night is held (22:00 in a storm, the clock stopped, no Horror Director) so only
// streaming changes the world. At the start of every lap, standing at the same spot after a
// forced GC, it samples the JS heap and three's GPU memory (geometries, textures, their bytes,
// programs) and the scene's object count; also every 30 s on the way, for the record. Lap 1's
// start is the baseline (the first lap warms every POI's assets): every later lap's start stays
// within ±10% of it. Writes `test-results/soak.json`. Local only, alone on an idle machine.

const MINUTES = Number(process.env.SOAK_MINUTES ?? 30);
const FLY_MPS = 15;
const LOOK_AHEAD_M = 20;
const TOLERANCE = 0.1;
const SAMPLE_EVERY_S = 30;
const OUT = 'test-results/soak.json';
/** Out and back along each spur; the highway out first and home last. */
const LEGS: readonly (readonly [string, 'out' | 'back'])[] = [
  ['road:highway', 'out'],
  ['road:ridge-service', 'out'],
  ['road:ridge-service', 'back'],
  ['road:ghat-road', 'out'],
  ['road:ghat-road', 'back'],
  ['road:haveli-drive', 'out'],
  ['road:haveli-drive', 'back'],
  ['road:highway', 'back'],
];

type Memory = {
  geometries: number;
  textures: number;
  programs: number;
  renderTargets: number;
  texturesMb: number;
  attributesMb: number;
  totalMb: number;
  heapMb: number | null;
};
type Sample = Memory & {
  atS: number;
  lap: number;
  lapStart: boolean;
  sceneObjects: number;
  colliders: number;
  activeChunks: number;
};
type SoakHook = {
  memory(): Memory;
  scene(): { traverse(visit: (o: unknown) => void): void };
  time: { scale(gameSecondsPerSecond: number): void };
};

test.use({ launchOptions: { args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] } });

test(`memory soak: ${MINUTES} minutes of laps`, async ({ page, renderer }) => {
  test.skip(!!process.env.CI, 'the soak runs on Dev hardware (CI has no GPU)');
  test.setTimeout((MINUTES + 15) * 60_000);
  await openGame(page, renderer, 'weather=storm&time=22:00&nocreatures');
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click();
  await expect.poll(() => flowState(page)).toBe('playing');
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  await page.evaluate(() => (window.__DS__ as unknown as SoakHook).time.scale(0));

  const lap = await page.evaluate((legs) => {
    const ds = window.__DS__;
    if (!ds) return [];
    const out: [number, number][] = [];
    for (const [id, dir] of legs) {
      const road = ds.terrain.road(id) ?? [];
      out.push(...(dir === 'out' ? road : [...road].reverse()));
    }
    return out;
  }, LEGS);
  expect(lap.length).toBeGreaterThan(100);

  const samples: Sample[] = [];
  const t0 = Date.now();
  let lapNo = 0;
  while ((Date.now() - t0) / 60_000 < MINUTES) {
    // The lap's start: the same spot (the dhaba end of the highway), still, after a GC.
    const [sx, sz] = lap[0] ?? [0, 0];
    await page.evaluate(
      ([x, z]) => window.__DS__?.teleport([x, window.__DS__.terrain.heightAt(x, z) + 0.05, z]),
      [sx, sz] as const,
    );
    await page.waitForTimeout(5000);
    samples.push(await sample(page, (Date.now() - t0) / 1000, lapNo, true));
    await fly(page, lap, (Date.now() - t0) / 1000, lapNo, samples, t0);
    lapNo++;
  }
  // One more lap start after the last lap.
  samples.push(await sample(page, (Date.now() - t0) / 1000, lapNo, true));

  const starts = samples.filter((s) => s.lapStart);
  const base = starts[1];
  await mkdir('test-results', { recursive: true });
  await writeFile(
    OUT,
    `${JSON.stringify(
      {
        renderer,
        date: new Date().toISOString(),
        commit: execSync('git rev-parse --short HEAD').toString().trim(),
        minutes: MINUTES,
        laps: lapNo,
        lapM: Math.round(lapLength(lap)),
        tolerance: TOLERANCE,
        starts,
        samples,
      },
      null,
      1,
    )}\n`,
  );
  expect(base, 'at least two laps').toBeDefined();
  if (!base) return;
  for (const s of starts.slice(2)) {
    const at = `lap ${s.lap} start`;
    within(s.heapMb ?? 0, base.heapMb ?? 0, `${at} heap MiB`);
    within(s.totalMb, base.totalMb, `${at} GPU MiB`);
    within(s.texturesMb, base.texturesMb, `${at} texture MiB`);
    within(s.geometries, base.geometries, `${at} geometries`);
    within(s.textures, base.textures, `${at} textures`);
    within(s.sceneObjects, base.sceneObjects, `${at} scene objects`);
  }
});

function within(value: number, base: number, what: string): void {
  expect
    .soft(value, `${what}: ${value} against ${base}`)
    .toBeLessThanOrEqual(base * (1 + TOLERANCE));
  expect
    .soft(value, `${what}: ${value} against ${base}`)
    .toBeGreaterThanOrEqual(base * (1 - TOLERANCE));
}

function lapLength(points: readonly (readonly [number, number])[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1] ?? [0, 0];
    const [bx, bz] = points[i] ?? [0, 0];
    m += Math.hypot(bx - ax, bz - az);
  }
  return m;
}

async function sample(page: Page, atS: number, lap: number, lapStart: boolean): Promise<Sample> {
  const s = await page.evaluate(() => {
    const w = window as unknown as { gc?: () => void };
    w.gc?.();
    const ds = window.__DS__ as unknown as SoakHook & NonNullable<typeof window.__DS__>;
    let sceneObjects = 0;
    ds.scene().traverse(() => {
      sceneObjects++;
    });
    const state = ds.state();
    const m = ds.memory();
    const r = (v: number) => Math.round(v * 10) / 10;
    return {
      ...m,
      texturesMb: r(m.texturesMb),
      attributesMb: r(m.attributesMb),
      totalMb: r(m.totalMb),
      heapMb: m.heapMb === null ? null : r(m.heapMb),
      sceneObjects,
      colliders: state.physics?.colliders ?? 0,
      activeChunks: state.streaming?.chunks.active ?? 0,
    };
  });
  return { ...s, atS: Math.round(atS), lap, lapStart };
}

/** One lap along `points`, sampling every SAMPLE_EVERY_S on the way. */
async function fly(
  page: Page,
  points: readonly (readonly [number, number])[],
  startS: number,
  lap: number,
  samples: Sample[],
  t0: number,
): Promise<void> {
  await page.evaluate(
    ([pts, mps, lookAhead]) => {
      const ds = window.__DS__;
      if (!ds) return;
      const s = [0];
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1] ?? [0, 0];
        const [bx, bz] = pts[i] ?? [0, 0];
        s.push((s[i - 1] ?? 0) + Math.hypot(bx - ax, bz - az));
      }
      const total = s[s.length - 1] ?? 0;
      let seg = 0;
      const at = (d: number): [number, number] => {
        while (seg < pts.length - 2 && (s[seg + 1] ?? 0) < d) seg++;
        const [ax, az] = pts[seg] ?? [0, 0];
        const [bx, bz] = pts[seg + 1] ?? [0, 0];
        const span = (s[seg + 1] ?? 0) - (s[seg] ?? 0) || 1;
        const t = Math.min(1, Math.max(0, (d - (s[seg] ?? 0)) / span));
        return [ax + (bx - ax) * t, az + (bz - az) * t];
      };
      const flight = { done: false };
      (window as unknown as { __soak: typeof flight }).__soak = flight;
      const began = performance.now();
      let yaw = 0;
      const step = (): void => {
        const d = ((performance.now() - began) / 1000) * mps;
        if (d >= total) {
          flight.done = true;
          return;
        }
        const keep = seg;
        const [lx, lz] = at(Math.min(total, d + lookAhead));
        seg = keep;
        const [x, z] = at(d);
        if (Math.hypot(lx - x, lz - z) > 1)
          yaw = (Math.atan2(-(lx - x), -(lz - z)) * 180) / Math.PI;
        ds.teleport([x, ds.terrain.heightAt(x, z) + 0.05, z], { yawDeg: yaw, pitchDeg: 0 });
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    [points, FLY_MPS, LOOK_AHEAD_M] as const,
  );
  let next = startS + SAMPLE_EVERY_S;
  for (;;) {
    const done = await page.evaluate(
      () => (window as unknown as { __soak?: { done: boolean } }).__soak?.done ?? true,
    );
    if (done) return;
    const nowS = (Date.now() - t0) / 1000;
    if (nowS >= next) {
      samples.push(await sample(page, nowS, lap, false));
      next = nowS + SAMPLE_EVERY_S;
    }
    await page.waitForTimeout(1000);
  }
}
