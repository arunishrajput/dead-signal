import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Interiors (P10.5) at Bhola Dhaba (P10.6), the default spawn, at night in the rain: inside the
// back room the sky's fill fades out, the reverb is the room's, the ambience goes interior, the
// rain stops at the camera and the interior is drawn; 30 m out on the road, looking away or at the
// dhaba past the portal range, the interior isn't drawn (fewer draw calls than with it shown and
// casting, as before P10.5); its lamps are in the light pool while the POI is near and leave it
// far away. State only (draw calls compared only where the page draws: not on CI).

const CI = !!process.env.CI;
const POI = 'poi:dhaba';
/** Teleports and their colliders on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;

/** `__DS__.state().interiors` (game/world/WorldBuildings.tsx). */
type InteriorsState = {
  rooms: number;
  volumes: number;
  shelters: number;
  lights: number;
  lit: number;
  visible: number;
  room: string | null;
  ambient: number;
  environment: number;
  space: string | null;
};
type InteriorsHook = {
  inside(): { poi: string; room: string | null } | null;
  visible(poi: string): boolean;
  pin(poi: string, shown: boolean | null): void;
  cast(poi: string, on: boolean | null): void;
};
type Hook = {
  interiors?: InteriorsHook;
  buildings?: {
    poi(id: string): { markers: Record<string, number[]> } | null;
    stats(): { poi: string; draws: number }[];
  };
};

const interiors = (page: Page): Promise<InteriorsState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: InteriorsState } | undefined)?.interiors,
  );

const visible = (page: Page): Promise<boolean> =>
  page.evaluate((id) => (window.__DS__ as unknown as Hook).interiors?.visible(id) ?? false, POI);

/** The POI's drawn meshes (`__DS__.buildings.stats().draws`: shell, interior, glow). */
const meshes = (page: Page): Promise<number> =>
  page.evaluate(
    (id) =>
      (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id)?.draws ?? 0,
    POI,
  );

/** The median scene-pass draw calls over a few frames, after the view has settled. */
const drawCalls = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    for (let i = 0; i < 30; i++) await frame();
    const xs: number[] = [];
    for (let i = 0; i < 9; i++) {
      await frame();
      xs.push(window.__DS__?.perf().drawCalls ?? 0);
    }
    xs.sort((a, b) => a - b);
    return xs[4] ?? 0;
  });

/** Stands the player on the ground at (x, z) (`yawDeg` 0 faces −z, 180 faces +z). */
async function standAt(page: Page, x: number, z: number, yawDeg: number): Promise<void> {
  await page.evaluate(
    ([px, pz, yaw]) => {
      const ds = window.__DS__;
      ds?.teleport([px, ds.terrain.heightAt(px, pz), pz], { yawDeg: yaw, pitchDeg: 0 });
    },
    [x, z, yawDeg] as const,
  );
}

test('inside a room: no sky fill or rain, the room’s reverb, the interior drawn; culled outside; lamps near only', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba&time=22:00&weather=rain');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Near: three rooms (the hall, the back room, the booth), the roofs' shelters (three roofs and
  // the verandah's), the hall's two bulbs and tube, the back room's lantern, the booth's bulb (its
  // own: P16's shrine on the old road is near too).
  const own = () =>
    page.evaluate(() =>
      (
        window.__DS__ as unknown as {
          interiors: { stats(): { poi: string; lights: number }[] };
        }
      ).interiors
        .stats()
        .find((s) => s.poi === 'poi:dhaba'),
    );
  await expect.poll(async () => (await own())?.lights ?? 0, { timeout: STATE_MS }).toBe(5);
  const near = await interiors(page);
  expect(near?.rooms).toBe(3);
  expect(near?.volumes).toBe(3);
  expect(near?.shelters).toBeGreaterThanOrEqual(4);
  const marker = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id)?.markers ?? null,
    POI,
  );
  const inside = marker?.['back-room'];
  const front = marker?.front;
  if (!inside || !front) throw new Error('no back-room/front markers');

  // Inside the back room (its door shut), by the lantern.
  await page.evaluate(
    (at) => window.__DS__?.teleport(at as [number, number, number], { yawDeg: 0, pitchDeg: 0 }),
    inside,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await expect
    .poll(async () => (await interiors(page))?.room ?? null, { timeout: STATE_MS })
    .toBe(`${POI}/room:back-room-0`);
  const room = await interiors(page);
  expect(room?.ambient).toBeLessThan(0.5);
  expect(room?.environment).toBeLessThan(0.5);
  expect(room?.space).toBe('room');
  await expect.poll(() => visible(page), { timeout: STATE_MS }).toBe(true);
  // The rain stops at the camera; the reverb is the room's, the ambience interior.
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().rain?.sheltered), {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().reverb?.space), { timeout: STATE_MS })
    .toBe(room?.space);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().ambience?.weights.interior ?? 0), {
      timeout: STATE_MS,
    })
    .toBeGreaterThan(0.9);
  const insideMeshes = await meshes(page);

  // 30 m out from the front wall (the POI is turned 180°: its fronts face world −z, the road's
  // side), looking away: the interior isn't drawn, the rain is back.
  const awayZ = (front[2] ?? 0) - 25;
  await standAt(page, front[0] ?? 0, awayZ, 0);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await expect.poll(() => visible(page), { timeout: STATE_MS }).toBe(false);
  expect((await interiors(page))?.room).toBeNull();
  expect(await meshes(page)).toBeLessThan(insideMeshes);
  expect(await page.evaluate(() => window.__DS__?.state().rain?.sheltered)).toBe(false);
  expect((await interiors(page))?.ambient).toBe(1);

  // Turned to face the dhaba from there (past the portal range): still culled, and fewer draw
  // calls than with the interior shown and casting (P10.3's way).
  await standAt(page, front[0] ?? 0, awayZ, 180);
  await expect.poll(() => visible(page), { timeout: STATE_MS }).toBe(false);
  if (!CI) {
    const culled = await drawCalls(page);
    await page.evaluate((id) => {
      const ds = window.__DS__ as unknown as Hook;
      ds.interiors?.pin(id, true);
      ds.interiors?.cast(id, true);
    }, POI);
    const shown = await drawCalls(page);
    await page.evaluate((id) => {
      const ds = window.__DS__ as unknown as Hook;
      ds.interiors?.pin(id, null);
      ds.interiors?.cast(id, null);
    }, POI);
    test.info().annotations.push({
      type: 'draw calls at 30 m',
      description: `culled ${culled}, shown and casting ${shown}`,
    });
    expect(culled).toBeLessThan(shown);
  }

  // ~400 m away (and over 500 m from any other POI) the POI isn't near: its lamps leave the pool
  // and its rooms their volumes.
  await standAt(page, (front[0] ?? 0) + 400, front[2] ?? 0, 90);
  await expect
    .poll(async () => (await interiors(page))?.lights ?? -1, { timeout: STATE_MS })
    .toBe(0);
  expect((await interiors(page))?.volumes).toBe(0);
  expect(await visible(page)).toBe(false);
  expect(consoleErrors).toEqual([]);
});
