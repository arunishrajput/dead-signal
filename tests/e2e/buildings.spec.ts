import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// POIs in the open world (P10.3) at Bhola Dhaba (P10.6), the default spawn: built time-sliced
// behind the loading screen; within 120 m its interior shows and its colliders exist; far away
// they are parked below the world (never removed: Rapier 0.19.2), and they come back on return.
// The bazaar and the mandir, over 800 m off, aren't built. State only (no pixel reads), so it runs
// on CI's software GL too.

const CI = !!process.env.CI;
const POI = 'poi:dhaba';
/** Teleports and their colliders on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
/** A floor marker inside each of the dhaba's rooms (clear of props: where a player stands). */
const ROOM_MARKERS: Record<string, string> = {
  [`${POI}/room:hall-0`]: 'hall',
  [`${POI}/room:back-room-0`]: 'back-room',
  [`${POI}/room:pco-0`]: 'pco',
};

/** `__DS__.buildings` (game/world/WorldBuildings.tsx); not in the fixtures' hook type. */
type PoiStats = {
  poi: string;
  tier: 'near' | 'shell' | 'hidden';
  built: boolean;
  slices: number;
  maxSliceMs: number;
  triangles: number;
  draws: number;
  colliders: { active: number; parked: number };
  fade: number;
  distanceM: number;
  bytes: number;
};
type PoiInfo = {
  origin: { x: number; y: number; z: number; yawDeg: number };
  bounds: { min: number[]; max: number[] };
  rooms: { id: string; min: number[]; max: number[] }[];
  markers: Record<string, number[]>;
};
type Cast = { y: number; surface: string; building: boolean } | null;
type BuildingsHook = {
  stats(): PoiStats[];
  poi(id: string): PoiInfo | null;
  castDown(x: number, z: number, fromY?: number): Cast;
};

const allStats = (page: Page): Promise<PoiStats[]> =>
  page.evaluate(
    () =>
      (window.__DS__ as unknown as { buildings?: BuildingsHook } | undefined)?.buildings?.stats() ??
      [],
  );

const poiStats = async (page: Page, id = POI): Promise<PoiStats | undefined> =>
  (await allStats(page)).find((s) => s.poi === id);

const castDown = (page: Page, x: number, z: number, fromY: number): Promise<Cast | undefined> =>
  page.evaluate(
    ([px, pz, py]) =>
      (window.__DS__ as unknown as { buildings?: BuildingsHook } | undefined)?.buildings?.castDown(
        px,
        pz,
        py,
      ),
    [x, z, fromY] as const,
  );

test('builds the dhaba at the spawn, parks its colliders far away and brings them back', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);

  // Built behind the loading screen, near, colliders in place.
  const near = await poiStats(page);
  expect(near?.built).toBe(true);
  expect(near?.tier).toBe('near');
  expect(near?.fade).toBe(1);
  expect(near?.colliders.active).toBeGreaterThan(50);
  expect(near?.colliders.parked).toBe(0);
  expect(near?.triangles).toBeGreaterThan(10_000);
  test.info().annotations.push({
    type: 'build',
    description: `${near?.slices} slices, slice max ${near?.maxSliceMs.toFixed(2)} ms, ${((near?.bytes ?? 0) / 1024).toFixed(0)} KiB, ${near?.colliders.active} colliders`,
  });
  // The other POIs are far past the view distance: not built, not shown.
  for (const far of ['poi:bazaar', 'poi:mandir']) {
    const s = await poiStats(page, far);
    expect(s?.tier, far).toBe('hidden');
    expect(s?.built, far).toBe(false);
  }

  // A ray down in every room, from just under its ceiling at a floor marker, lands on its floor:
  // a building's.
  const info = await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as { buildings?: BuildingsHook } | undefined)?.buildings?.poi(id) ??
      null,
    POI,
  );
  expect(info).not.toBeNull();
  if (!info) return;
  expect(info.rooms.map((r) => r.id).sort()).toEqual(Object.keys(ROOM_MARKERS).sort());
  const spot = (roomId: string): number[] => {
    const at = info.markers[ROOM_MARKERS[roomId] ?? ''];
    if (!at) throw new Error(`no marker in ${roomId}`);
    return at;
  };
  for (const r of info.rooms) {
    const [x = 0, , z = 0] = spot(r.id);
    const hit = await castDown(page, x, z, (r.max[1] ?? 0) - 0.05);
    expect(hit?.building, r.id).toBe(true);
    expect(hit?.y, r.id).toBeCloseTo(r.min[1] ?? 0, 2);
  }
  const hall = info.rooms.find((r) => r.id === `${POI}/room:hall-0`);
  if (!hall) throw new Error('no hall');
  const [hx = 0, , hz = 0] = spot(hall.id);
  const floorY = hall.min[1] ?? 0;
  const ceilingY = hall.max[1] ?? 0;

  // ~400 m away: the interior and colliders go (parked, not removed).
  await page.evaluate(
    ([x, z]) => {
      const ds = window.__DS__;
      ds?.teleport([x, ds.terrain.heightAt(x, z), z], { yawDeg: 90, pitchDeg: 0 });
    },
    [info.origin.x + 400, info.origin.z] as const,
  );
  await expect
    .poll(async () => (await poiStats(page))?.colliders.parked ?? 0, { timeout: STATE_MS })
    .toBe(near?.colliders.active ?? -1);
  const far = await poiStats(page);
  expect(['shell', 'hidden']).toContain(far?.tier);
  expect(far?.colliders.active).toBe(0);
  expect(far?.fade).toBe(0);
  const gone = await castDown(page, hx, hz, ceilingY - 0.05);
  expect(gone?.building ?? false).toBe(false);

  // Back on the road before it: the same colliders return.
  const front = info.markers.front ?? [info.origin.x, info.origin.y, info.origin.z];
  await page.evaluate(
    (at) => window.__DS__?.teleport(at as [number, number, number], { yawDeg: 180 }),
    front,
  );
  await expect
    .poll(async () => (await poiStats(page))?.colliders.active ?? 0, { timeout: STATE_MS })
    .toBe(near?.colliders.active ?? -1);
  const back = await poiStats(page);
  expect(back?.tier).toBe('near');
  expect(back?.colliders.parked).toBe(0);
  const floor = await castDown(page, hx, hz, ceilingY - 0.05);
  expect(floor?.building).toBe(true);
  expect(floor?.y).toBeCloseTo(floorY, 2);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  expect(consoleErrors).toEqual([]);
});
