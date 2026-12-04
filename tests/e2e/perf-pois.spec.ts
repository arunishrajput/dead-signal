import { execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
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

// The POI sweep (P18.1, `pnpm perf:pois`): CPU and GPU timings, draw calls, triangles and memory at
// every place in the open world, per quality tier. It opens the world at 22:00 in a storm (the
// lamps lit, rain, lightning and the particles at their heaviest; `PERF_WEATHER` for another
// state) with no Horror Director (`?nocreatures`: nothing spawns mid-measure), switches the relay
// station's power and ON AIR on (every story lamp lit), then teleports to each POI's marker and to
// its built markers (doors, rooms, the places the story stands the player: spaced apart, at most
// `MAX_VIEWS` a POI), and at each turns a full circle at eye height, recording every frame. The
// first view of a POI turns once unrecorded first (streaming and first-use compiles after a
// teleport aren't normal traversal: the perf route flies in for that). Budgets (PRD §6.1, soft:
// every view is reported): draw calls, triangles and GPU texture memory per tier, the paired
// frame p95. Writes `test-results/perf-pois.json` and a table in `test-results/perf-pois.md`.
// Local only, alone on an idle machine: `pnpm perf:pois` (`PERF_TIERS=low,high`, all four by
// default; `PERF_POIS=dhaba,bazaar` for a subset).

type Tier = 'low' | 'medium' | 'high' | 'ultra';
type V3 = [number, number, number];

/** PRD §6.1, per tier. */
const BUDGETS = {
  p95FrameMs: 18,
  hitchMs: 50,
  drawCalls: {
    low: { webgpu: 150, webgl: 120 },
    medium: { webgpu: 250, webgl: 200 },
    high: { webgpu: 400, webgl: 300 },
    ultra: { webgpu: 600, webgl: 450 },
  },
  triangles: { low: 800_000, medium: 1_500_000, high: 2_500_000, ultra: 4_000_000 },
  textureMb: { low: 256, medium: 512, high: 768, ultra: 1200 },
} as const;

const WEATHER = process.env.PERF_WEATHER ?? 'storm';
const TIERS = (process.env.PERF_TIERS ?? 'low,medium,high,ultra')
  .split(',')
  .map((t) => t.trim())
  .filter((t): t is Tier => t in BUDGETS.triangles);
const ONLY = process.env.PERF_POIS?.split(',').map((p) => p.trim().replace(/^poi:/, ''));

/** A POI's views: its layout marker, then built markers at least this far apart. */
const VIEW_SPACING_M = 6;
const MAX_VIEWS = 8;
/** One recorded full turn. */
const SPIN_S = 4;
/** The unrecorded turn at a POI's first view. */
const WARM_SPIN_S = 3;
/** Stillness after a teleport within a POI, before recording. */
const SETTLE_MS = 600;
const STREAM_TIMEOUT_MS = 30_000;
/** The story lamps' flags (content/narrative/lamps.ts): every station lamp and ON AIR lit. */
const LAMP_FLAGS = ['flag:n5.power', 'flag:n5.studio'];
const OUT_JSON = 'test-results/perf-pois.json';
const OUT_MD = 'test-results/perf-pois.md';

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
type Hook = {
  memory(): Memory;
  narrative: { setFlag(key: string, value?: boolean): void; evaluate(): void };
  buildings?: {
    stats(): { poi: string; built: boolean }[];
    poi(id: string): { markers: Record<string, V3> } | null;
  };
};
type View = {
  poi: string;
  view: string;
  at: V3;
  pairP95: number;
  maxMs: number;
  hitches: number;
  systemsP95: number;
  drawsMax: number;
  drawsMaxYaw: number;
  trianglesMax: number;
  programsNew: number;
  memory: Memory;
};

const hook = (page: Page) =>
  page.evaluate(() => Boolean((window.__DS__ as unknown as Hook | undefined)?.memory));

for (const tier of TIERS) {
  test(`POI sweep at ${tier} in ${WEATHER}`, async ({ page, renderer }) => {
    test.skip(!!process.env.CI, 'perf budgets are measured on Dev hardware (CI has no GPU)');
    test.setTimeout(90 * 60_000);
    await openGame(page, renderer, `quality=${tier}&weather=${WEATHER}&time=22:00&nocreatures`);
    await newGame(page);
    const begin = page.getByRole('button', { name: /Click to begin/ });
    await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
    await begin.click();
    await expect.poll(() => flowState(page)).toBe('playing');
    await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
    expect(await hook(page)).toBe(true);
    await page.evaluate((flags) => {
      const ds = window.__DS__ as unknown as Hook;
      for (const f of flags) ds.narrative.setFlag(f, true);
      ds.narrative.evaluate();
    }, LAMP_FLAGS);

    const layout = await page.evaluate(() => window.__DS__?.level.markers ?? {});
    const pois = Object.entries(layout)
      .filter(([name]) => name !== 'spawn' && (!ONLY || ONLY.includes(name)))
      .sort(([, a], [, b]) => a[0] - b[0] || a[2] - b[2]);
    expect(pois.length).toBeGreaterThan(0);

    const views: View[] = [];
    for (const [name, marker] of pois) {
      const poiId = `poi:${name}`;
      // The layout marker first (outside, on the terrain), then wait for the POI to build.
      await standAt(page, marker, 0);
      const built = await waitBuilt(page, poiId);
      const extra = built ? await builtViews(page, poiId, marker) : [];
      let first = true;
      for (const [view, at] of [['approach', marker] as const, ...extra]) {
        await standAt(page, at, 0);
        if (first) await spin(page, at, WARM_SPIN_S, false);
        else await page.waitForTimeout(SETTLE_MS);
        first = false;
        const result = await spin(page, at, SPIN_S, true);
        if (!result) continue;
        views.push({ poi: name, view, at: round3(at), ...result });
      }
    }

    const budget = {
      draws: BUDGETS.drawCalls[tier][renderer],
      triangles: BUDGETS.triangles[tier],
      textureMb: BUDGETS.textureMb[tier],
    };
    const info = await page.evaluate(() => ({
      canvas: window.__DS__?.renderer(),
      quality: window.__DS__?.quality.tier(),
    }));
    const key = `${renderer}:${tier}:${WEATHER}`;
    await writeResults(key, {
      renderer,
      tier,
      weather: WEATHER,
      date: new Date().toISOString(),
      commit: execSync('git rev-parse --short HEAD').toString().trim(),
      ...info,
      budget,
      views,
    });
    await writeTable(key, budget, views);

    for (const v of views) {
      const where = `${v.poi}/${v.view}`;
      expect.soft(v.drawsMax, `${where} draws`).toBeLessThanOrEqual(budget.draws);
      expect.soft(v.trianglesMax, `${where} triangles`).toBeLessThanOrEqual(budget.triangles);
      expect
        .soft(v.memory.texturesMb, `${where} texture MiB`)
        .toBeLessThanOrEqual(budget.textureMb);
      expect.soft(v.pairP95, `${where} paired p95`).toBeLessThanOrEqual(BUDGETS.p95FrameMs);
    }
  });
}

/** Stands the player at a point's feet (no ray down: a roof may be above). */
async function standAt(page: Page, at: readonly number[], yawDeg: number): Promise<void> {
  await page.evaluate(
    ([p, yaw]) =>
      window.__DS__?.teleport([p[0] ?? 0, (p[1] ?? 0) + 0.02, p[2] ?? 0], {
        yawDeg: yaw,
        pitchDeg: 0,
      }),
    [at, yawDeg] as const,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STREAM_TIMEOUT_MS).catch(() => {
    // A marker over a gap (a ladder's foot, a ghat step) may never ground: measure it anyway.
  });
  await expect
    .poll(async () => page.evaluate(() => window.__DS__?.state().streaming?.inFlight ?? 0), {
      timeout: STREAM_TIMEOUT_MS,
    })
    .toBe(0)
    .catch(() => {});
}

/** Whether the POI has a prefab and built within the timeout (terraces and scars have none). */
async function waitBuilt(page: Page, poiId: string): Promise<boolean> {
  const known = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).buildings?.stats().some((s) => s.poi === id) ?? false,
    poiId,
  );
  if (!known) return false;
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) =>
            (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id)
              ?.built ?? false,
          poiId,
        ),
      { timeout: STREAM_TIMEOUT_MS },
    )
    .toBe(true);
  return true;
}

/** The built POI's markers, spaced apart from each other and from the approach, at most MAX_VIEWS. */
async function builtViews(
  page: Page,
  poiId: string,
  approach: V3,
): Promise<(readonly [string, V3])[]> {
  const markers = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id)?.markers ?? {},
    poiId,
  );
  const picked: (readonly [string, V3])[] = [];
  const taken: V3[] = [approach];
  for (const [name, at] of Object.entries(markers).sort(([a], [b]) => a.localeCompare(b))) {
    if (picked.length >= MAX_VIEWS - 1) break;
    const apart = taken.every(
      (t) => Math.hypot(t[0] - at[0], (t[1] - at[1]) * 2, t[2] - at[2]) >= VIEW_SPACING_M,
    );
    if (!apart) continue;
    taken.push(at);
    picked.push([name, at]);
  }
  return picked;
}

/**
 * One full turn at `at` over `seconds`, every animation frame placing the view; recorded, the
 * frame summary, the yaw of the most draws, new programs compiled meanwhile and memory after.
 */
async function spin(
  page: Page,
  at: V3,
  seconds: number,
  record: boolean,
): Promise<Omit<View, 'poi' | 'view' | 'at'> | null> {
  return page.evaluate(
    async ([p, s, rec]) => {
      const ds = window.__DS__;
      if (!ds) return null;
      const hook = ds as unknown as Hook;
      const programs0 = hook.memory().programs;
      if (rec) ds.perfRecord.start(Math.ceil(s * 300));
      const t0 = performance.now();
      let drawsMax = 0;
      let drawsMaxYaw = 0;
      await new Promise<void>((done) => {
        const step = (): void => {
          const t = (performance.now() - t0) / 1000 / s;
          if (t >= 1) {
            done();
            return;
          }
          const yawDeg = t * 360;
          ds.teleport([p[0], p[1] + 0.02, p[2]], { yawDeg, pitchDeg: 0 });
          const draws = ds.perf().drawCalls;
          if (draws > drawsMax) {
            drawsMax = draws;
            drawsMaxYaw = Math.round(yawDeg);
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      if (!rec) return null;
      const run: PerfRecording = ds.perfRecord.stop();
      const memory = hook.memory();
      const r2 = (v: number) => Math.round(v * 100) / 100;
      return {
        pairP95: r2(run.framePairMs.p95),
        maxMs: r2(run.frameMs.max),
        hitches: run.hitches,
        systemsP95: r2(run.systemsMs.p95),
        drawsMax: Math.max(drawsMax, run.drawCalls.max),
        drawsMaxYaw,
        trianglesMax: run.triangles.max,
        programsNew: memory.programs - programs0,
        memory: {
          ...memory,
          texturesMb: r2(memory.texturesMb),
          attributesMb: r2(memory.attributesMb),
          totalMb: r2(memory.totalMb),
          heapMb: memory.heapMb === null ? null : r2(memory.heapMb),
        },
      };
    },
    [at, seconds, record] as const,
  );
}

const round3 = (v: V3): V3 => [v[0], v[1], v[2]].map((n) => Math.round(n * 10) / 10) as V3;

async function writeResults(key: string, results: object): Promise<void> {
  await mkdir('test-results', { recursive: true });
  let all: Record<string, unknown> = {};
  try {
    all = JSON.parse(await readFile(OUT_JSON, 'utf8')) as Record<string, unknown>;
  } catch {
    // First run.
  }
  all[key] = results;
  await writeFile(OUT_JSON, `${JSON.stringify(all, null, 1)}\n`);
}

/** A markdown table per run, appended: the views over any budget first, then each POI's peak. */
async function writeTable(
  key: string,
  budget: { draws: number; triangles: number; textureMb: number },
  views: readonly View[],
): Promise<void> {
  const over = (v: View) =>
    v.drawsMax > budget.draws ||
    v.trianglesMax > budget.triangles ||
    v.memory.texturesMb > budget.textureMb ||
    v.pairP95 > BUDGETS.p95FrameMs;
  const peaks = new Map<string, View>();
  for (const v of views) {
    const p = peaks.get(v.poi);
    if (!p || v.drawsMax > p.drawsMax) peaks.set(v.poi, v);
  }
  const row = (v: View) =>
    `| ${v.poi}/${v.view} | ${v.pairP95} | ${v.maxMs} | ${v.hitches} | ${v.systemsP95} | ${v.drawsMax} (yaw ${v.drawsMaxYaw}) | ${(v.trianglesMax / 1e6).toFixed(2)} M | ${v.memory.texturesMb} | ${v.memory.geometries} | ${v.memory.heapMb ?? '—'} | ${v.programsNew} |`;
  const lines = [
    `## ${key} (${new Date().toISOString()})`,
    `Budgets: draws ${budget.draws}, triangles ${(budget.triangles / 1e6).toFixed(1)} M, textures ${budget.textureMb} MiB, paired p95 ${BUDGETS.p95FrameMs} ms. ${views.length} views, ${views.filter(over).length} over.`,
    '',
    '| View | Pair p95 | Max | Hitches | Systems p95 | Draws max | Triangles | Tex MiB | Geometries | Heap MiB | New programs |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...views.filter(over).map((v) => row(v).replace(/^\| /, '| **over** ')),
    ...[...peaks.values()].map(row),
    '',
  ];
  let before = '';
  try {
    before = await readFile(OUT_MD, 'utf8');
  } catch {
    // First run.
  }
  await writeFile(OUT_MD, `${before}${lines.join('\n')}\n`);
}
