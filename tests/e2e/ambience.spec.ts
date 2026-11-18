import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The ambience (BUILD_PLAN P9.4): zones from the world's layout weigh procedural beds; a walk
// across a zone's edge must crossfade them, never jump. State only (CI draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 15_000 };
const ambience = (page: Page) => page.evaluate(() => window.__DS__?.state().ambience);

type Sample = { weights: Record<string, number>; beds: Record<string, number> };

test('a walk from the dhaba’s meadow into the forest crossfades the beds', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world compiles cold in each fresh worker; CI draws in software');
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  await openGame(page, renderer, 'time=22:00&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);
  // At the dhaba (a meadow), at night: the crickets and frogs are up, the zone settled.
  await expect
    .poll(async () => (await ambience(page))?.weights.meadow ?? 0, POLL)
    .toBeGreaterThan(0.95);
  const start = await ambience(page);
  expect(start?.night).toBe(1);
  expect(start?.ready).toBe(true);
  expect(start?.beds['bed:insects']).toBeGreaterThan(0.9);

  // Walk 220 m east (5 m every 100 ms) out of the meadow into the deodar forest, sampling the
  // ambience as it goes; then wait for the crossfade to settle.
  const samples: Sample[] = await page.evaluate(async () => {
    const ds = window.__DS__;
    if (!ds) throw new Error('no __DS__');
    const out: Sample[] = [];
    const take = () => {
      const a = ds.state().ambience;
      if (a) out.push({ weights: { ...a.weights }, beds: { ...a.beds } });
    };
    let y = ds.state().player?.feet[1] ?? 0;
    for (let i = 0; i <= 44; i++) {
      const x = -860 + 5 * i;
      // On the ground (under it, the bounds would put the player back at the dhaba).
      y = ds.level.castDown(x, -720)?.y ?? y;
      ds.teleport([x, y + 0.05, -720], { yawDeg: -90 });
      take();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    for (let i = 0; i < 60; i++) {
      take();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return out;
  });

  // Smooth: no bed's level moves more than a little between samples 100 ms apart.
  let steepest = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (!a || !b) continue;
    for (const id of Object.keys(b.beds)) {
      steepest = Math.max(steepest, Math.abs((b.beds[id] ?? 0) - (a.beds[id] ?? 0)));
    }
  }
  test.info().annotations.push({ type: 'steepest step', description: steepest.toFixed(3) });
  expect(steepest).toBeLessThan(0.08);
  // The crossfade eases in game time, which CI's software GL runs slower than the clock: wait
  // for it to settle rather than trusting the walk's last sample.
  await expect
    .poll(async () => (await ambience(page))?.weights.forest ?? 0, POLL)
    .toBeGreaterThan(0.9);
  const end = await ambience(page);
  expect(end?.weights.forest).toBeGreaterThan(0.9);
  expect(end?.weights.meadow).toBeLessThan(0.1);
  // The forest has fewer crickets and no frogs.
  expect(end?.beds['bed:insects']).toBeLessThan(0.65);
  expect(end?.beds['bed:frogs']).toBeLessThan(0.1);
  expect(consoleErrors).toEqual([]);
});

test('one-shots play on spatial emitters and thunder answers a strike', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world compiles cold in each fresh worker; CI draws in software');
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  // Clear: no strikes of the weather's own between the flash and its thunder.
  await openGame(page, renderer, 'time=22:00&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await ambience(page))?.ready, POLL).toBe(true);
  for (const id of ['shot:owl', 'shot:jackals', 'shot:dog', 'shot:creak']) {
    expect(await page.evaluate((shot) => window.__DS__?.ambience.fire(shot), id)).toBe(true);
  }
  expect(
    (await page.evaluate(() => window.__DS__?.state().spatial))?.emitters,
  ).toBeGreaterThanOrEqual(4);
  const before = (await ambience(page))?.thunders ?? 0;
  await page.evaluate(() => window.__DS__?.lightning.strike({ distanceM: 1200 }));
  // 1200 m: the clap arrives ~3.5 s after the flash.
  await expect.poll(async () => (await ambience(page))?.thunders, POLL).toBeGreaterThan(before);
  // Every temporary emitter is released when its sound ends; what stays is the story's loops
  // (P16.1: Gurnam's engine idling at the junction through Night 1).
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const st = window.__DS__?.state() as
            | { spatial?: { emitters: number }; soundLoops?: string[] }
            | undefined;
          return (st?.spatial?.emitters ?? 0) - (st?.soundLoops?.length ?? 0);
        }),
      { timeout: CI ? 120_000 : 20_000 },
    )
    .toBe(0);
  expect(consoleErrors).toEqual([]);
});
