import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  flowState,
  openGame,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// The open world's grass (BUILD_PLAN P5.5): blades in a ring round the camera, out to the quality
// tier's radius, growing where the splat has grass and never on a road.

const CI = !!process.env.CI;
/** PRD §6.1: the grass radius per tier, m. */
const RADIUS_M: Readonly<Record<string, number>> = { low: 20, medium: 35, high: 55, ultra: 80 };
/** In the big meadow north of town. */
const MEADOW: readonly [number, number] = [60, 720];

const grass = (page: Page) => page.evaluate(() => window.__DS__?.state().grass);

async function intoMeadow(page: Page, renderer: Parameters<typeof openGame>[1]): Promise<void> {
  await openGame(page, renderer, 'level=world');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(([x, z]) => {
    const ds = window.__DS__;
    ds?.teleport([x, ds.terrain.heightAt(x, z), z], { yawDeg: 30, pitchDeg: -12 });
  }, MEADOW);
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  await expect.poll(async () => (await grass(page))?.pending, { timeout: 15_000 }).toBe(0);
}

test('grows grass in the meadow out to the tier’s radius, and none on the road', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await intoMeadow(page, renderer);

  const state = await grass(page);
  const tier = (await page.evaluate(() => window.__DS__?.quality.tier())) ?? '';
  expect(state?.tierRadiusM).toBe(RADIUS_M[tier]);
  // WebGL draws a smaller ring.
  if (renderer === 'webgpu') expect(state?.radiusM).toBe(state?.tierRadiusM);
  else expect(state?.radiusM).toBeLessThan(state?.tierRadiusM ?? 0);
  expect(state?.patches).toBeGreaterThan(5);
  expect(state?.blades).toBeGreaterThan(1000);

  // The ring field holds what the terrain says: grass where the player stands, none on the road.
  const ground = await page.evaluate(([x, z]) => {
    const ds = window.__DS__;
    if (!ds) return null;
    let road: [number, number] = [0, 0];
    let best = Number.POSITIVE_INFINITY;
    for (const [rx, rz] of ds.terrain.road('road:ridge-service', 2) ?? []) {
      const d = Math.hypot(rx - x, rz - z);
      if (d < best) {
        best = d;
        road = [Math.round(rx), Math.round(rz)];
      }
    }
    return {
      field: ds.grass.field(x, z),
      sample: ds.grass.sample(x, z),
      road: ds.grass.sample(road[0], road[1]),
    };
  }, MEADOW);
  expect(ground?.field).toEqual(ground?.sample);
  expect(ground?.field[1]).toBeGreaterThan(0.3);
  expect(ground?.road[1]).toBe(0);
  await page.screenshot({ path: test.info().outputPath('grass-meadow.png') });
  expect(consoleErrors).toEqual([]);
});

test('follows the quality tier at runtime: the ring resizes and nothing breaks', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(CI, 'CI pins the tier with ?quality=low');
  // Every switch makes a new sun light (its cascades follow the tier, P6.3), which recompiles
  // every lit material: seconds each on WebGL.
  test.setTimeout(150_000);
  await intoMeadow(page, renderer);
  // The torch's shadow comes and goes with Low: its light is rebuilt each time (FlashlightRig).
  await page.evaluate(() => window.__DS__?.input.press('flashlight'));
  for (const tier of ['low', 'ultra', 'low', 'medium', 'high']) {
    const started = Date.now();
    await page.evaluate((t) => window.__DS__?.quality.set(t), tier);
    // A new sun light (and the torch's shadow coming or going with Low) recompiles every lit
    // material (WebGL compiles synchronously: seconds).
    await expect
      .poll(async () => (await grass(page))?.tierRadiusM, { timeout: 30_000 })
      .toBe(RADIUS_M[tier]);
    // The ring refills after the recompile, which runs long with other workers compiling too.
    await expect.poll(async () => (await grass(page))?.pending, { timeout: 30_000 }).toBe(0);
    test.info().annotations.push({ type: tier, description: `${Date.now() - started} ms` });
    // A few frames at the new tier, with meshes hidden at the last one shown again.
    await page.waitForTimeout(800);
    expect(await flowState(page)).toBe('playing');
  }
  expect(consoleErrors).toEqual([]);
});
