import {
  expect,
  expectPlayer,
  openGame,
  playerState,
  simulateOnlyOnCI,
  startGame,
  tapRapidly,
  test,
} from './fixtures.ts';

// The whole player stack through __DS__.input (input → intent → controller → camera) on each
// backend. The controller's edge cases are covered headless in controller.rapier.test.ts.

test('walks up the 0.18 m stairs and is stopped by the 0.4 m ones', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => window.__DS__?.teleport('stairsLowBottom', { yawDeg: 0 }));
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  await expectPlayer(page, (p) => p.feet[1] > 1.75 && p.grounded);
  await page.evaluate(() => window.__DS__?.input.releaseAll());

  await page.evaluate(() => window.__DS__?.teleport('stairsHighBottom', { yawDeg: 0 }));
  await page.evaluate(() => window.__DS__?.input.hold('moveForward'));
  await page.waitForTimeout(2000);
  const blocked = await playerState(page);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  expect(blocked?.feet[1]).toBeLessThan(0.1);
  expect(blocked?.feet[2]).toBeGreaterThan(-4);
  expect(consoleErrors).toEqual([]);
});

test('crouches through the low tunnel and stands up after it', async ({ page, renderer }) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => window.__DS__?.teleport('tunnelEntrance', { yawDeg: 0 }));
  await page.evaluate(() => {
    window.__DS__?.input.press('crouch');
    window.__DS__?.input.hold('moveForward');
  });
  await expectPlayer(page, (p) => p.stance === 'crouching' && p.feet[2] < -6.5);
  // Toggling crouch off under the roof keeps the player crouched until there's headroom.
  await page.evaluate(() => window.__DS__?.input.press('crouch'));
  await expectPlayer(page, (p) => !p.wantsCrouch);
  expect((await playerState(page))?.stance).toBe('crouching');
  await expectPlayer(page, (p) => p.feet[2] < -10.2 && p.stance === 'standing', 15_000);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  await page.screenshot({ path: test.info().outputPath('after-tunnel.png') });
});

test('the camera moves smoothly at 30 FPS and bobs only without Reduce Motion', async ({
  page,
  renderer,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  // Walk the sprint lane (+x at yaw −90°), sampling the camera on every simulated frame.
  const walk = async (fps: number | null) => {
    await page.evaluate((f) => window.__DS__?.frameLimit(f), fps);
    await page.evaluate(() => {
      window.__DS__?.teleport('laneStart', { yawDeg: -90 });
      window.__DS__?.input.hold('moveForward');
    });
    // Wait on the simulation, not the clock: a slow start may run only a few frames in a second.
    // Walk speed comes in 0.2 s; half a second also lets the bob fade (0.12 s) after a toggle.
    const startS = (await page.evaluate(() => window.__DS__?.state().sim?.elapsedS)) ?? 0;
    await expect
      .poll(() => page.evaluate(() => window.__DS__?.state().sim?.elapsedS ?? 0))
      .toBeGreaterThan(startS + 0.5);
    await expectPlayer(page, (p) => p.speedMps > 1.59);
    const sample = await page.evaluate(async () => {
      const xs: number[] = [];
      const ys: number[] = [];
      const ts: number[] = [];
      let lastFrame = -1;
      const end = performance.now() + 1200;
      while (performance.now() < end) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const s = window.__DS__?.state();
        if (!s?.sim || !s.camera || s.sim.frame === lastFrame) continue;
        lastFrame = s.sim.frame;
        xs.push(s.camera.position[0]);
        ys.push(s.camera.position[1]);
        // Simulated time minus what the substep cap dropped (a hitch over 66 ms in headless).
        ts.push(s.sim.elapsedS - s.sim.droppedS);
      }
      const speeds = xs
        .slice(1)
        .map((x, i) => (x - (xs[i] ?? 0)) / ((ts[i + 1] ?? 0) - (ts[i] ?? 0)));
      return { speeds, yRange: Math.max(...ys) - Math.min(...ys) };
    });
    await page.evaluate(() => window.__DS__?.input.releaseAll());
    return sample;
  };

  const limited = await walk(30);
  expect(limited.speeds.length).toBeGreaterThan(10);
  for (const speed of limited.speeds) expect(Math.abs(speed - 1.6)).toBeLessThan(0.05);
  expect(limited.yRange).toBeGreaterThan(0.015);

  await page.evaluate(() =>
    window.__DS__?.settings.update({ accessibility: { reduceMotion: true } }),
  );
  const calm = await walk(null);
  expect(calm.yRange).toBeLessThan(0.001);
  await page.evaluate(() => window.__DS__?.frameLimit(null));
});

test('the torch lights the dark room, focuses, and shakes back to full when low', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  await openGame(page, renderer, 'level=greybox');
  await startGame(page);
  await simulateOnlyOnCI(page);
  const torch = () => page.evaluate(() => window.__DS__?.state().flashlight);
  await page.evaluate(() =>
    window.__DS__?.teleport([19.2, 0.02, -5.2], { yawDeg: 35, pitchDeg: -12 }),
  );
  expect((await torch())?.on).toBe(false);
  await page.evaluate(() => window.__DS__?.input.press('flashlight'));
  await expect.poll(async () => (await torch())?.level).toBe(1);
  await page.screenshot({ path: test.info().outputPath('torch-dark-room.png') });

  await page.evaluate(() => window.__DS__?.input.hold('focusBeam'));
  await expect.poll(async () => (await torch())?.coneDeg ?? 0).toBeLessThan(13);
  await page.evaluate(() => window.__DS__?.input.release('focusBeam'));

  // A dying cell: mash the button. A shake is 3 presses within 1 s of sim time; whichever press
  // completes it (the first press of the test may count), the light ends up on at full beam and
  // later presses inside the window are ignored. The taps run inside the page, a few frames
  // apart, so a slow software renderer can't stretch them past the window.
  await page.evaluate(() => window.__DS__?.flashlight.setCharge(0.05));
  await tapRapidly(page, 'flashlight', 3);
  const shaken = await torch();
  expect(shaken?.on).toBe(true);
  expect(shaken?.boostS).toBeGreaterThan(0);
  expect(shaken?.level).toBe(1);
  expect(consoleErrors).toEqual([]);
});
