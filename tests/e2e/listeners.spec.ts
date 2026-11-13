import type { Page } from '@playwright/test';
import type { RendererOption } from './fixtures.ts';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 120_000 : 30_000, intervals: [250, 500, 1_000] };

/** `__DS__.listeners` (`game/ai/listeners/listeners-debug.ts`, P14.6). */
type ListenerInfo = {
  i: number;
  pos: [number, number, number];
  wakes: boolean;
  inView: boolean;
  seen: boolean;
  moving: boolean;
};
type ListenersStats = {
  count: number;
  active: boolean;
  visible: number;
  inView: number;
  observed: number;
  moving: number;
  raysLastFrame: number;
  drawCalls: number;
  grabs: number;
};
type FanOptions = { behind?: boolean; fromM?: number; spreadDeg?: number; spacingM?: number };
/** The hook's parts these specs use (the shared `DebugHook` type predates the Listeners). */
type Hook = {
  listeners: {
    active(on?: boolean): boolean;
    stats(): ListenersStats;
    stress(n: number, o?: FanOptions): { from: number; to: number };
    reset(): number;
    list(n?: number, from?: number): ListenerInfo[];
    ward(x?: number, z?: number, radiusM?: number): string;
    unward(id: string): boolean;
  };
  state(): { player?: { feet: [number, number, number] }; fear?: { bpm: number } };
};

const stats = (page: Page) =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).listeners.stats());

/** Positions of `n` Listeners from index `from`. */
const positions = (page: Page, n: number, from = 0) =>
  page.evaluate(
    ([count, start]) =>
      (window.__DS__ as unknown as Hook).listeners.list(count, start).map((l) => l.pos),
    [n, from] as const,
  );

/** The nearest of `n` Listeners from `from` (awake ones only) to the player, m (flat). */
const nearestTo = (page: Page, n: number, from = 0) =>
  page.evaluate(
    ([count, start]) => {
      const h = window.__DS__ as unknown as Hook;
      const feet = h.state().player?.feet ?? [0, 0, 0];
      let best = Number.POSITIVE_INFINITY;
      for (const l of h.listeners.list(count, start)) {
        if (l.wakes) best = Math.min(best, Math.hypot(l.pos[0] - feet[0], l.pos[2] - feet[2]));
      }
      return best;
    },
    [n, from] as const,
  );

const simS = (page: Page) => page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0);

/** Waits `s` seconds of simulation time (CI's software loop runs slower than the wall clock). */
async function waitSim(page: Page, s: number): Promise<void> {
  const from = await simS(page);
  await expect.poll(async () => (await simS(page)) - from, POLL).toBeGreaterThanOrEqual(s);
}

const flat = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

async function open(page: Page, renderer: RendererOption, query = ''): Promise<void> {
  await openGame(page, renderer, `level=world&spawn=bazaar&time=23:00&weather=clear${query}`);
  await startGame(page);
}

/**
 * P14.6 (GDD §8.4, §7.7): the Listeners are still until the broadcast wakes them; then those out
 * of sight close in while those in view freeze; a lit diya holds them at its 6 m; one that
 * reaches the player grabs: fear to the max, shunted back 30 m.
 */
test('the Listeners wait, close in unseen, freeze in view, keep off a diya and grab', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold; CI simulates in software');
  await open(page, renderer);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => window.__DS__?.time.scale(0));
  const start = await page.evaluate(() => window.__DS__?.state().player?.feet ?? [0, 0, 0]);

  // Inert: nothing moves before the broadcast.
  const placed = await stats(page);
  expect(placed.count).toBeGreaterThan(200);
  expect(placed.active).toBe(false);
  const before = await positions(page, placed.count);
  await waitSim(page, 3);
  expect(await positions(page, placed.count)).toEqual(before);
  expect((await stats(page)).raysLastFrame).toBe(0);

  // A diya at the player's feet; a few before them (in view, in the open) and a few behind.
  const { wardId, front, back } = await page.evaluate(() => {
    const l = (window.__DS__ as unknown as Hook).listeners;
    return {
      wardId: l.ward(),
      front: l.stress(5, { fromM: 8, spreadDeg: 12 }),
      back: l.stress(5, { behind: true, fromM: 16, spreadDeg: 20 }),
    };
  });
  const frontAt = await positions(page, 5, front.from);
  const woke = await positions(page, back.to);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).listeners.active(true));
  expect((await stats(page)).active).toBe(true);

  // Those behind come on until the diya's edge stops them; those in view never move.
  await expect.poll(() => nearestTo(page, 5, back.from), POLL).toBeLessThan(6.5);
  const frontNow = await positions(page, 5, front.from);
  for (let k = 0; k < 5; k++) {
    expect(flat(frontNow[k] ?? [], frontAt[k] ?? [])).toBeLessThan(0.05);
  }
  // A while later: those behind wait at the edge, and nobody has stepped inside the diya's 6 m
  // (the chowk's crowd stands within it, in view: frozen where they were), and no grab.
  await waitSim(page, 2);
  expect(await nearestTo(page, 5, back.from)).toBeGreaterThanOrEqual(6 - 0.01);
  const stepsIn = await page.evaluate((was) => {
    const h = window.__DS__ as unknown as Hook;
    const feet = h.state().player?.feet ?? [0, 0, 0];
    return h.listeners
      .list(was.length)
      .filter((l, k) => {
        const from = was[k] ?? l.pos;
        const moved = Math.hypot(l.pos[0] - from[0], l.pos[2] - from[2]) > 0.01;
        return moved && Math.hypot(l.pos[0] - feet[0], l.pos[2] - feet[2]) < 6 - 0.01;
      })
      .map((l) => l.i);
  }, woke);
  expect(stepsIn).toEqual([]);
  expect((await stats(page)).grabs).toBe(0);

  // The grab: no diya, the crowd as placed and one right behind. The heart is read the frame it
  // happens (it eases off the max within seconds).
  await page.evaluate((id) => {
    const l = (window.__DS__ as unknown as Hook).listeners;
    l.unward(id);
    l.active(false);
    l.reset();
    l.stress(1, { behind: true, fromM: 3 });
    l.active(true);
  }, wardId);
  const grabbed = await page.evaluate(
    (timeoutMs) =>
      new Promise<{ bpm: number; feet: [number, number, number] } | null>((resolve) => {
        const h = window.__DS__ as unknown as Hook;
        const until = performance.now() + timeoutMs;
        const tick = () => {
          if (h.listeners.stats().grabs >= 1) {
            resolve({ bpm: h.state().fear?.bpm ?? 0, feet: h.state().player?.feet ?? [0, 0, 0] });
          } else if (performance.now() > until) resolve(null);
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    POLL.timeout,
  );
  expect(grabbed).not.toBeNull();
  expect(grabbed?.bpm ?? 0).toBeGreaterThanOrEqual(175);
  expect(flat(grabbed?.feet ?? start, start)).toBeGreaterThanOrEqual(25);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).listeners.active(false));
  expect(consoleErrors).toEqual([]);
});

/**
 * The budget with 500 more in view (PRD §6.1 at High): the scene's draw calls, the Listeners' own
 * (two), and the p95 frame time in the quietest of a few windows (other specs share the GPU).
 * Local only: CI draws in software.
 */
test('500 Listeners in view stay within the draw and frame budgets', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(CI, 'frame budgets need a GPU');
  test.slow(true, 'the open world loads cold');
  await open(page, renderer, '&quality=high');
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  const added = await page.evaluate(() =>
    (window.__DS__ as unknown as Hook).listeners.stress(500, { fromM: 4 }),
  );
  expect(added.to - added.from).toBe(500);
  await expect.poll(async () => (await stats(page)).visible, POLL).toBeGreaterThanOrEqual(500);
  const shown = await stats(page);
  expect(shown.drawCalls).toBeLessThanOrEqual(4);

  const budget = { drawCalls: renderer === 'webgpu' ? 400 : 300, p95Ms: 18 };
  let best = Number.POSITIVE_INFINITY;
  let drawCalls = 0;
  for (let k = 0; k < 6 && best > budget.p95Ms; k++) {
    await page.evaluate(() => window.__DS__?.perfReset());
    await expect
      .poll(() => page.evaluate(() => window.__DS__?.perf().samples ?? 0), POLL)
      .toBeGreaterThanOrEqual(120);
    const perf = await page.evaluate(() => window.__DS__?.perf());
    best = Math.min(best, perf?.p95Ms ?? Number.POSITIVE_INFINITY);
    drawCalls = perf?.drawCalls ?? 0;
  }
  test.info().annotations.push({
    type: 'perf',
    description: JSON.stringify({ renderer, p95Ms: best, drawCalls, listeners: shown }),
  });
  expect(drawCalls).toBeLessThanOrEqual(budget.drawCalls);
  expect(best).toBeLessThanOrEqual(budget.p95Ms);
  expect(consoleErrors).toEqual([]);
});
