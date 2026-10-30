import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Footsteps (BUILD_PLAN P9.5): each surface plays its own sounds, crouching is quieter, and the
// open world's wet ground splashes. State only (CI draws in software).

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 90_000 : 15_000 };

type Step = { surface: string; foot: string; layers: string[]; gain: number };

const footsteps = (page: Page) => page.evaluate(() => window.__DS__?.state().footsteps);

/** Walks forward from `from` (facing −z) for `ms`, returning every step heard on the way. */
async function walk(
  page: Page,
  from: [number, number, number],
  ms: number,
  crouched = false,
): Promise<Step[]> {
  return page.evaluate(
    async ([at, duration, crouch]) => {
      const ds = window.__DS__;
      if (!ds) throw new Error('no __DS__');
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      ds.teleport(at, { yawDeg: 0 });
      for (let i = 0; i < 3; i++) await frame();
      if (crouch) ds.input.press('crouch');
      ds.input.hold('moveForward');
      const steps: Step[] = [];
      let seen = ds.state().footsteps?.played ?? 0;
      const until = performance.now() + duration;
      while (performance.now() < until) {
        await frame();
        const f = ds.state().footsteps;
        if (f?.last && f.played > seen) {
          seen = f.played;
          steps.push(f.last);
        }
      }
      ds.input.releaseAll();
      if (crouch) ds.input.press('crouch');
      return steps;
    },
    [from, ms, crouched] as const,
  );
}

const PATCHES = [
  ['gravel', 'sfx/step-gravel'],
  ['mud', 'squelch'],
  ['puddle', 'splash'],
  ['grass', 'sfx/step-grass'],
  ['tin', 'sfx/step-tin'],
  ['carpet', 'sfx/step-carpet'],
] as const;

test('the greybox’s surfaces each sound their own, and a crouch is quieter', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'audio does not depend on the renderer');
  test.slow(CI, '45–60 s on CI’s software GL: past 60 s on a slow runner (P9 close)');
  await openGame(page, renderer, 'level=greybox&weather=clear');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect.poll(async () => (await footsteps(page))?.ready, POLL).toBe(true);
  expect((await footsteps(page))?.sounds.failed).toBe(0);
  const markers = await page.evaluate(() => window.__DS__?.level.markers ?? {});

  const walks: Record<string, Step[]> = {};
  for (const [surface, expected] of [...PATCHES, ['wood', 'sfx/step-wood'] as const]) {
    const m = markers[surface === 'wood' ? 'roomCenter' : surface];
    if (!m) throw new Error(`no marker for ${surface}`);
    // From 0.8 m in front of the patch's centre to 0.8 m past it: never off the patch.
    const steps = await walk(page, [m[0], m[1], m[2] + 0.8], 1000);
    walks[surface] = steps;
    expect(steps.length, `steps on ${surface}`).toBeGreaterThan(0);
    for (const s of steps) {
      expect(s.surface).toBe(surface);
      expect(
        s.layers.some((l) => l.startsWith(expected)),
        `${surface}: ${s.layers}`,
      ).toBe(true);
    }
  }
  // The ground between the patches is dirt.
  const dirt = await walk(page, [-4, 0.05, 11.8], 1000);
  expect(dirt.every((s) => s.surface === 'dirt' && s.layers[0]?.startsWith('sfx/step-dirt'))).toBe(
    true,
  );

  const grass = markers.grass;
  if (!grass) throw new Error('no grass marker');
  const crouched = await walk(page, [grass[0], grass[1], grass[2] + 0.8], 1500, true);
  expect(crouched.length).toBeGreaterThan(0);
  const walkGain = Math.max(...(walks.grass ?? []).map((s) => s.gain));
  const crouchGain = Math.max(...crouched.map((s) => s.gain));
  expect(crouchGain).toBeLessThan(walkGain * 0.75);
  expect(consoleErrors).toEqual([]);
});

test('the open world: asphalt, the verge, and terrain puddles once soaked', async ({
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
  await expect.poll(async () => (await footsteps(page))?.ready, POLL).toBe(true);

  /** The nearest spot round the dhaba whose ground the colliders hear as `surface`. */
  const find = (surface: string) =>
    page.evaluate((want) => {
      const ds = window.__DS__;
      if (!ds) return null;
      const feet = ds.state().player?.feet ?? [0, 0, 0];
      for (let r = 2; r < 40; r += 0.5) {
        for (let a = 0; a < 360; a += 10) {
          const x = feet[0] + r * Math.cos((a * Math.PI) / 180);
          const z = feet[2] + r * Math.sin((a * Math.PI) / 180);
          // Only where the ground up to 1 m ahead (−z, the walk's way) is the same.
          const hit = ds.level.castDown(x, z);
          const mid = ds.level.castDown(x, z - 0.5);
          const ahead = ds.level.castDown(x, z - 1);
          if (hit?.surface === want && mid?.surface === want && ahead?.surface === want) {
            return [x, hit.y, z] as [number, number, number];
          }
        }
      }
      return null;
    }, surface);

  // Dry: the junction's asphalt and the gravel verge.
  await page.evaluate(() => window.__DS__?.weather.wetness(0));
  for (const [surface, sound] of [
    ['stone', 'sfx/step-concrete'],
    ['gravel', 'sfx/step-gravel'],
  ] as const) {
    const at = await find(surface);
    expect(at, `${surface} near the dhaba`).not.toBeNull();
    if (!at) return;
    const steps = await walk(page, [at[0], at[1] + 0.05, at[2]], 1000, true);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => s.surface === surface && s.layers[0]?.startsWith(sound))).toBe(true);
    expect(steps.some((s) => s.layers.includes('splash'))).toBe(false);
  }

  // Soaked: wet asphalt adds a splash; a drawn puddle is heard as a puddle.
  await page.evaluate(() => window.__DS__?.weather.wetness(1));
  const asphalt = await find('stone');
  if (!asphalt) return;
  const wetSteps = await walk(page, [asphalt[0], asphalt[1] + 0.05, asphalt[2]], 1000, true);
  expect(wetSteps.some((s) => s.layers.includes('splash'))).toBe(true);
  const spot = await find('puddle');
  expect(spot, 'a puddle near the dhaba once soaked').not.toBeNull();
  if (!spot) return;
  // Crouch-walk 0.9 m across it (the spot and 1 m ahead are all puddle): a stride or two.
  const steps = await walk(page, [spot[0], spot[1] + 0.05, spot[2]], 1000, true);
  expect(steps.length, 'steps in the puddle').toBeGreaterThan(0);
  expect(steps.some((s) => s.surface === 'puddle' && s.layers.includes('splash'))).toBe(true);
  expect(consoleErrors).toEqual([]);
});
