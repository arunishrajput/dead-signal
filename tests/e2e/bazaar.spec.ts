import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The bazaar and its chowk (P10.6) at `?spawn=bazaar`, at night in the rain: it's built and near
// when play starts, its decals painted; the tea stall and the radio shop are rooms (the listener
// inside the tea stall hears the room's reverb and the interior ambience, the rain stops), its
// doors start in their prefab states and its markers are where scripts will look for them.
// State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const POI = 'poi:bazaar';

type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  triangles: number;
  props: { meshes: number; missing: number } | null;
};
type DecalStats = {
  ready: boolean;
  pois: { poi: string; shell: number; interior: number; meshes: number }[];
};
type InteriorsState = {
  rooms: number;
  volumes: number;
  lights: number;
  lit: number;
  room: string | null;
  space: string | null;
};
type Hook = {
  buildings?: {
    stats(): PoiStats[];
    decals(): DecalStats;
    poi(id: string): {
      markers: Record<string, [number, number, number]>;
      rooms: readonly { id: string }[];
    } | null;
  };
  doors?: { state(id: string): string | null };
};

const interiors = (page: Page): Promise<InteriorsState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: InteriorsState } | undefined)?.interiors,
  );

const room = async (page: Page): Promise<string | null> => (await interiors(page))?.room ?? null;

const doorState = (page: Page, id: string): Promise<string | null> =>
  page.evaluate((d) => (window.__DS__ as unknown as Hook).doors?.state(d) ?? null, id);

/** Stands the player at a POI marker's feet (no ray down: a roof is above), facing `yawDeg`. */
async function standAt(page: Page, at: readonly number[], yawDeg: number): Promise<void> {
  await page.evaluate(
    ([p, yaw]) =>
      window.__DS__?.teleport([p[0] ?? 0, (p[1] ?? 0) + 0.02, p[2] ?? 0], {
        yawDeg: yaw,
        pitchDeg: 0,
      }),
    [at, yawDeg] as const,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
}

test('the bazaar: built at ?spawn=bazaar; the tea stall and the radio shop are rooms', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=bazaar&time=22:00&weather=rain');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await page.evaluate(() => window.__DS__?.time.scale(0));

  // Built and near when play starts (the level waits for POIs within view of the spawn).
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    POI,
  );
  expect(stats?.built).toBe(true);
  expect(stats?.tier).toBe('near');
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  expect(stats?.props?.missing).toBe(0);

  // Its boards, posters and calendars: painted, outside and inside, in two meshes.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.pois.find((p) => p.poi === POI)).toEqual({
    poi: POI,
    shell: 15,
    interior: 4,
    meshes: 2,
  });

  // Its rooms and lamps. Lamps and volumes register for near POIs only, and since P16.2 the
  // talkies and the bus stand are near the chowk too: the bazaar's own, from its stats (the
  // interiors' room count spans every built POI, so its rooms come from its build).
  const own = () =>
    page.evaluate(
      (id) =>
        (
          window.__DS__ as unknown as {
            interiors: { stats(): { poi: string; lights: number; volumes: number; lit: number }[] };
          }
        ).interiors
          .stats()
          .find((s) => s.poi === id),
      POI,
    );
  await expect.poll(async () => (await own())?.lights ?? 0, { timeout: STATE_MS }).toBe(4);
  const near = await own();
  const rooms = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id)?.rooms.length ?? null,
    POI,
  );
  expect(rooms).toBe(2);
  expect(near?.volumes).toBe(2);
  expect(near?.lit).toBe(2);
  expect(await doorState(page, `${POI}/door:tea-stall`)).toBe('open');
  expect(await doorState(page, `${POI}/door:radio-shop`)).toBe('closed');
  expect(await doorState(page, `${POI}/door:chemist-0-front-0`)).toBe('locked');

  const markers = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id)?.markers ?? null,
    POI,
  );
  for (const name of ['chowk', 'street', 'tea-stall', 'radio-shop', 'transformer']) {
    expect(markers?.[name], `marker ${name}`).toBeDefined();
  }
  const tea = markers?.['tea-stall'];
  const radio = markers?.['radio-shop'];
  if (!tea || !radio) throw new Error('no tea-stall/radio-shop markers');

  // In the tea stall: a room's reverb, the interior ambience, out of the rain.
  await standAt(page, tea, 0);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:tea-stall-0`);
  expect((await interiors(page))?.space).toBe('room');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().reverb?.space), { timeout: STATE_MS })
    .toBe('room');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().ambience?.weights.interior ?? 0), {
      timeout: STATE_MS,
    })
    .toBeGreaterThan(0.9);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().rain?.sheltered), {
      timeout: STATE_MS,
    })
    .toBe(true);

  // The radio shop is a room of its own.
  await standAt(page, radio, 0);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:radio-shop-0`);
  expect((await interiors(page))?.space).toBe('room');

  test.info().annotations.push({
    type: 'bazaar',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});
