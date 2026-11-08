import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  openGame,
  playerState,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// The roadside furniture (BUILD_PLAN P5.7): the power line, crash barriers, signboards in
// Devanagari and English, kilometre-stone faces, and the abandoned truck at the highway
// junction (the spawn), which is solid.

const CI = !!process.env.CI;
const roadside = (page: Page) => page.evaluate(() => window.__DS__?.state().roadside);

test('furnishes the roads and stops the player at the junction’s truck', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 15_000);

  const counts = await roadside(page);
  expect(counts?.poles).toBeGreaterThan(30);
  expect(counts?.spans).toBeGreaterThan(100);
  expect(counts?.barrierM).toBeGreaterThan(200);
  expect(counts?.signs).toBe(8);
  expect(counts?.plaques).toBeGreaterThan(0);
  expect(counts?.vehicles).toBe(2);
  expect(counts?.colliders).toBeGreaterThan(100);
  // The sign fonts are the bundled ones, with their Devanagari faces. `load` (not `check`, a
  // snapshot: on CI's slow runner a face can still be loading at that instant) waits for them.
  const fonts = await page.evaluate(async () => {
    const loaded = async (font: string, text: string) =>
      (await document.fonts.load(font, text)).some((f) => f.status === 'loaded');
    return {
      road: await loaded('700 32px "Mukta"', 'कालाघाट'),
      painted: await loaded('700 32px "Kalam"', 'भोला ढाबा'),
    };
  });
  expect(fonts).toEqual({ road: true, painted: true });

  // The junction (the AC screenshot): from the highway's start, looking up the road at the
  // route board's face, the dhaba's board and the truck.
  const truck = await page.evaluate(() => {
    const ds = window.__DS__;
    const found = ds?.roadside.vehicles().find((v) => v[0] === 'vehicle:gurnam-truck');
    const line = ds?.terrain.road('road:highway', 2);
    const start = line?.[0];
    const ahead = line?.[24];
    if (!ds || !found || !start || !ahead) return null;
    const [, x, , z, yaw] = found;
    const back = [start[0] + (ahead[0] - start[0]) * 0.35, start[1] + (ahead[1] - start[1]) * 0.35];
    const bx = back[0] ?? 0;
    const bz = back[1] ?? 0;
    ds.teleport([bx, ds.terrain.heightAt(bx, bz), bz], {
      yawDeg: (Math.atan2(-(ahead[0] - bx), -(ahead[1] - bz)) * 180) / Math.PI - 20,
      pitchDeg: 3,
    });
    return { x, z, yaw };
  });
  expect(truck).not.toBeNull();
  if (!truck) return;
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  await page.evaluate(() => window.__DS__?.input.press('flashlight'));
  await page.waitForTimeout(CI ? 3000 : 1200);
  await page.screenshot({ path: test.info().outputPath('junction.png') });

  // Walk into the truck's side, square to it at its middle: it stops the player.
  const side = await page.evaluate(
    ([x, z, yaw]) => {
      const ds = window.__DS__;
      if (!ds) return null;
      // The model's middle sits 0.77 m forward of its origin; +x is its right.
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const cx = x + fx * 0.77;
      const cz = z + fz * 0.77;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      for (const s of [1, -1]) {
        const px = cx + rx * s * 4.5;
        const pz = cz + rz * s * 4.5;
        if (Math.abs(ds.terrain.heightAt(px, pz) - ds.terrain.heightAt(cx, cz)) > 0.6) continue;
        ds.teleport([px, ds.terrain.heightAt(px, pz), pz], {
          yawDeg: (Math.atan2(rx * s, rz * s) * 180) / Math.PI,
          pitchDeg: 0,
        });
        return { cx, cz, rx: rx * s, rz: rz * s };
      }
      return null;
    },
    [truck.x, truck.z, truck.yaw] as const,
  );
  expect(side).not.toBeNull();
  if (!side) return;
  await expectPlayer(page, (p) => p.grounded && !p.held, 20_000);
  await page.waitForTimeout(600);
  const closest = await page.evaluate(
    async ([cx, cz, rx, rz, ms]) => {
      const ds = window.__DS__;
      // Distance from the truck's centre line, along the approach.
      const lateral = () => {
        const feet = ds?.state().player?.feet ?? [0, 0, 0];
        return (feet[0] - cx) * rx + (feet[2] - cz) * rz;
      };
      let min = lateral();
      ds?.input.hold('moveForward');
      const until = performance.now() + ms;
      while (performance.now() < until) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        min = Math.min(min, lateral());
      }
      ds?.input.releaseAll();
      return min;
    },
    [side.cx, side.cz, side.rx, side.rz, CI ? 8000 : 3000] as const,
  );
  test.info().annotations.push({ type: 'truck side', description: `${closest.toFixed(2)} m` });
  // The body is 2.4 m wide (the mirrors stick out further); the capsule is 0.3 m.
  expect(closest).toBeGreaterThan(1.2);
  expect(closest).toBeLessThan(2.4);
  expect((await playerState(page))?.grounded).toBe(true);
  expect(consoleErrors).toEqual([]);
});
