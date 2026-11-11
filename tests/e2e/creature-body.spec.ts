import type { Page } from '@playwright/test';
import {
  expect,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The Chudail's body (P13.5, `?level=creature`): she walks a loop driven by a Mover; her feet stay
// planted (IK), point backwards, and she drops to all fours. State only (no pixel reads), so it
// runs on CI's software GL too.

type BodyStats = {
  plantedDriftM: number;
  crawl: number;
  steps: number[];
  planted: boolean[];
  footForward: number[];
  backward: boolean;
};
type BodyState = {
  ready: boolean;
  mode: string;
  pos: [number, number, number];
  speedMps: number;
  gait: string;
  body: BodyStats | null;
};
type Mode = 'creep' | 'walk' | 'run' | 'sprint' | 'crawl';

/** The model loads and its two materials compile after play starts; slow on software GL. */
const READY_MS = process.env.CI ? 90_000 : 30_000;

async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: READY_MS });
  await expect.poll(() => flowState(page), { timeout: READY_MS }).toBe('playing');
}

const bodyState = (page: Page): Promise<BodyState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { creatureBody?: BodyState } | undefined)?.creatureBody,
  );

/** `__DS__.creatureBody` (game/level/CreatureShowcase.tsx); not in the fixtures' hook type. */
const call = (page: Page, name: 'mode' | 'backward', arg: Mode | boolean): Promise<void> =>
  page.evaluate(
    ([n, a]) => {
      const hook = (
        window.__DS__ as unknown as { creatureBody: Record<string, (v: unknown) => void> }
      ).creatureBody;
      hook[n as string]?.(a);
    },
    [name, arg] as const,
  );

const simS = (page: Page): Promise<number> =>
  page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0);

/** Waits for `seconds` of simulation time (CI's frames are slow and uneven). */
async function waitSim(page: Page, seconds: number): Promise<void> {
  const from = await simS(page);
  await expect.poll(() => simS(page), { timeout: READY_MS }).toBeGreaterThan(from + seconds);
}

test('walks the loop on planted, backward feet, and crawls on all fours', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(!!process.env.CI, 'software GL: the model compiles in play, frames are slow');
  await openGame(page, renderer, 'level=creature');
  await start(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await bodyState(page))?.ready, { timeout: READY_MS }).toBe(true);

  // Walking: she goes round, stepping, every planted foot stays put (< 2 cm).
  await call(page, 'mode', 'walk');
  await waitSim(page, 1.5);
  const before = await bodyState(page);
  await waitSim(page, 3);
  const walk = await bodyState(page);
  expect(walk?.mode).toBe('walk');
  expect(walk?.speedMps).toBeGreaterThan(1);
  const [x0 = 0, , z0 = 0] = before?.pos ?? [];
  const [x1 = 0, , z1 = 0] = walk?.pos ?? [];
  expect(Math.hypot(x1 - x0, z1 - z0)).toBeGreaterThan(1.5);
  const stepped = (walk?.body?.steps[0] ?? 0) - (before?.body?.steps[0] ?? 0);
  expect(stepped).toBeGreaterThanOrEqual(2);
  expect(walk?.body?.plantedDriftM).toBeLessThan(0.02);

  // Her tell: toes point against her travel; with the flag off they point ahead.
  for (const dot of walk?.body?.footForward ?? []) expect(dot).toBeLessThan(-0.9);
  await call(page, 'backward', false);
  await waitSim(page, 0.3);
  for (const dot of (await bodyState(page))?.body?.footForward ?? []) {
    expect(dot).toBeGreaterThan(0.9);
  }
  await call(page, 'backward', true);

  // Running: a looser bound (long strides, a flight phase).
  await call(page, 'mode', 'run');
  await waitSim(page, 3);
  const run = await bodyState(page);
  expect(run?.speedMps).toBeGreaterThan(4);
  expect(run?.body?.plantedDriftM).toBeLessThan(0.05);

  // The all-fours burst: the crawl blends in and the hands step as front feet.
  await call(page, 'mode', 'crawl');
  await waitSim(page, 1);
  const crawlFrom = await bodyState(page);
  await waitSim(page, 1.5);
  const crawl = await bodyState(page);
  expect(crawl?.gait).toBe('crawl');
  expect(crawl?.body?.crawl).toBe(1);
  expect((crawl?.body?.steps[2] ?? 0) - (crawlFrom?.body?.steps[2] ?? 0)).toBeGreaterThanOrEqual(2);
  expect(consoleErrors).toEqual([]);
});
