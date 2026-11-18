import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The open world's trees, undergrowth and props (BUILD_PLAN P5.3, P5.4): instanced around the
// player from the chunks' scatter, and solid where they should be: trunks and boulders stop the
// player (pooled colliders near the player).

const CI = !!process.env.CI;
/** Where the walks start from: a forest west of town. */
const FOREST: readonly [number, number] = [-520, -100];
const APPROACH_M = 4;

const trees = (page: Page) => page.evaluate(() => window.__DS__?.state().trees);
const props = (page: Page) => page.evaluate(() => window.__DS__?.state().props);

/**
 * Puts the player `APPROACH_M` from each target in turn (nearest first) until one has a side with
 * gentle ground and nothing else solid (trees, boulders, logs, stumps) near the path, facing it.
 * Returns the target, or null. Which trees stand depends on the quality tier's density (CI runs
 * Low), so the test can't hard-code a spot.
 */
async function approach(
  page: Page,
  targets: readonly (readonly [number, number, number, number])[],
): Promise<{ target: readonly [number, number, number, number] } | null> {
  return page.evaluate(
    ([candidates, distance]) => {
      const ds = window.__DS__;
      if (!ds) return null;
      const h = (x: number, z: number) => ds.terrain.heightAt(x, z);
      for (const target of candidates) {
        const [x, , z] = target;
        // Only what's solid: undergrowth, rocks and roots are walked through.
        const solid = [
          ...ds.trees.near(x, z, 10),
          ...(['boulder', 'log', 'stump'] as const).flatMap((id) => ds.props.near(x, z, 10, id)),
        ];
        const others = solid.filter(([ox, , oz]) => Math.hypot(ox - x, oz - z) > 0.05);
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const dx = Math.sin(a);
          const dz = Math.cos(a);
          let ok = true;
          // Gentle: no step over 0.3 m between samples half a metre apart (≈ 31°).
          for (let t = 0; t < distance * 2 && ok; t++) {
            const h0 = h(x + dx * (t / 2), z + dz * (t / 2));
            const h1 = h(x + dx * ((t + 1) / 2), z + dz * ((t + 1) / 2));
            if (Math.abs(h1 - h0) > 0.3) ok = false;
          }
          // Clear: nothing else within 1.8 m of the path.
          for (const [ox, , oz] of others) {
            const f = Math.max(0, Math.min(1, ((ox - x) * dx + (oz - z) * dz) / (distance + 1)));
            const px = x + dx * (distance + 1) * f;
            const pz = z + dz * (distance + 1) * f;
            if (Math.hypot(ox - px, oz - pz) < 1.8) ok = false;
          }
          if (!ok) continue;
          const sx = x + dx * distance;
          const sz = z + dz * distance;
          // Facing the target, (−dx, −dz): yaw 0 faces −z, so yaw = atan2(dx, dz).
          ds.teleport([sx, h(sx, sz), sz], {
            yawDeg: (Math.atan2(dx, dz) * 180) / Math.PI,
            pitchDeg: 0,
          });
          return { target };
        }
      }
      return null;
    },
    [targets, APPROACH_M] as const,
  );
}

/**
 * Walks forward for a while, sampling the feet every frame in the page, and returns the closest
 * the player came to the target's centre and where they ended. A solid target keeps them at
 * contact distance; without its collider they would walk straight through the centre. (A round
 * obstacle can let the capsule slide round it, so the end alone proves little.)
 */
async function walkInto(
  page: Page,
  found: { target: readonly number[] },
): Promise<{ closest: number; end: number }> {
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  // Colliders refresh four times a second.
  await page.waitForTimeout(600);
  return page.evaluate(
    async ([x, z, ms]) => {
      const ds = window.__DS__;
      const toTarget = () => {
        const feet = ds?.state().player?.feet ?? [0, 0, 0];
        return Math.hypot(feet[0] - x, feet[2] - z);
      };
      let closest = toTarget();
      ds?.input.hold('moveForward');
      const until = performance.now() + ms;
      while (performance.now() < until) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        closest = Math.min(closest, toTarget());
      }
      ds?.input.releaseAll();
      return { closest, end: toTarget() };
    },
    [found.target[0] ?? 0, found.target[2] ?? 0, CI ? 8000 : 3500] as const,
  );
}

async function intoForest(page: Page, renderer: Parameters<typeof openGame>[1]): Promise<void> {
  await openGame(page, renderer, 'level=world&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);
  await page.evaluate(([x, z]) => {
    const ds = window.__DS__;
    if (!ds) return;
    ds.teleport([x, ds.terrain.heightAt(x, z), z]);
  }, FOREST);
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  await page.waitForTimeout(500);
}

test('grows the forest round the player and stops them at a trunk', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await intoForest(page, renderer);
  // Chunks keep streaming in after the player is grounded (slowly on CI's software renderer).
  const STREAM = { timeout: process.env.CI ? 60_000 : 10_000 };
  await expect.poll(async () => (await trees(page))?.chunks, STREAM).toBeGreaterThan(20);
  await expect.poll(async () => (await trees(page))?.impostors, STREAM).toBeGreaterThan(500);

  const candidates = await page.evaluate(([x, z]) => {
    const near = window.__DS__?.trees.near(x, z, 40) ?? [];
    return near.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z));
  }, FOREST);
  const found = await approach(page, candidates);
  expect(found).not.toBeNull();
  if (!found) return;
  const walk = await walkInto(page, found);
  const radius = found.target[3];
  test.info().annotations.push({ type: 'trunk', description: JSON.stringify({ ...walk, radius }) });
  // Reached the trunk and never got inside it (the player's capsule is 0.3 m).
  expect(walk.closest).toBeGreaterThan(radius + 0.15);
  expect(walk.closest).toBeLessThan(radius + 0.8);
  expect((await trees(page))?.colliders).toBeGreaterThan(5);
  expect(consoleErrors).toEqual([]);
});

test('lays undergrowth and props round the player and stops them at a boulder', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await intoForest(page, renderer);
  const loaded = await props(page);
  expect(loaded?.kinds).toBe(7);
  expect((loaded?.lod0 ?? 0) + (loaded?.lod1 ?? 0)).toBeGreaterThan(50);

  const candidates = await page.evaluate(([x, z]) => {
    // Boulders favour slopes and are sparse: look further afield.
    const near = window.__DS__?.props.near(x, z, 150, 'boulder') ?? [];
    return near.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z));
  }, FOREST);
  const found = await approach(page, candidates);
  expect(found).not.toBeNull();
  if (!found) return;
  const walk = await walkInto(page, found);
  // The boulder's ball collider (tuning: 0.7 m at scale 1, centred just above the ground).
  const ball = 0.7 * (found.target[3] ?? 1);
  test.info().annotations.push({ type: 'boulder', description: JSON.stringify({ ...walk, ball }) });
  // Reached the boulder and never got inside its ball (the player's capsule is 0.3 m).
  expect(walk.closest).toBeGreaterThan(ball);
  expect(walk.closest).toBeLessThan(ball + 0.8);
  expect((await props(page))?.colliders).toBeGreaterThan(0);
  expect(consoleErrors).toEqual([]);
});
