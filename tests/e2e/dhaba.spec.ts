import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Bhola Dhaba (P10.6) at the junction, the default spawn, at night in the rain: it's built and near
// when play starts, its decals painted with the bundled fonts; in the hall the rain stops and the
// reverb is the hall's; the back-room door starts locked (P11.10), unlocked here `interact` opens it, walking through puts
// the listener in a room (the room's reverb, the interior ambience); the PCO booth is a room too.
// State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and walks on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const POI = 'poi:dhaba';
const BACK_DOOR = `${POI}/door:back-room`;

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
  faces: number;
  fonts: { painted: string; print: string } | null;
  pois: { poi: string; shell: number; interior: number; meshes: number }[];
};
type InteriorsState = {
  rooms: number;
  volumes: number;
  shelters: number;
  lights: number;
  room: string | null;
  space: string | null;
};
type Hook = {
  buildings?: {
    stats(): PoiStats[];
    decals(): DecalStats;
    poi(id: string): { markers: Record<string, [number, number, number]> } | null;
  };
  doors?: {
    list(): { id: string; state: string }[];
    state(id: string): string | null;
  };
  interaction?: { focus(): string | null };
  interiors?: { visible(poi: string): boolean };
};
type DoorAudioState = { ready: boolean; played: Record<'open' | 'creak', number> };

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

test('Bhola Dhaba: built at the spawn, decals painted; the back-room door opens into a room', async ({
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

  // Built and near when play starts (the level waits for POIs within view of the spawn).
  const stats = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.stats().find((s) => s.poi === id),
    POI,
  );
  expect(stats?.built).toBe(true);
  expect(stats?.tier).toBe('near');
  expect(stats?.distanceM ?? 99).toBeLessThan(25);
  expect(stats?.props?.missing).toBe(0);

  // Decals: painted into the atlas with the bundled fonts, four outside and four inside.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.fonts).toEqual({ painted: 'Kalam', print: 'Mukta' });
  expect(decals?.pois.find((p) => p.poi === POI)).toEqual({
    poi: POI,
    shell: 4,
    interior: 4,
    meshes: 2,
  });
  // The families shape Devanagari (the fonts' devanagari subsets are loaded). `load` waits for a
  // face still loading (`check` is a snapshot: on CI's slow runner it raced the load).
  expect(
    await page.evaluate(async () => {
      for (const f of ['Kalam', 'Mukta']) {
        const faces = await document.fonts.load(`700 24px "${f}"`, 'भोला ढाबा');
        if (!faces.some((face) => face.status === 'loaded')) return false;
      }
      return true;
    }),
  ).toBe(true);

  // Its rooms, roofs and lamps: its own lamps (P16: the old road's shrine, 100 m off, is near too).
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
  // Locked since P11.10 (its key is in the PCO booth: `keys.spec`).
  expect(await doorState(page, BACK_DOOR)).toBe('locked');
  expect(await doorState(page, `${POI}/door:pco`)).toBe('open');

  const markers = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id)?.markers ?? null,
    POI,
  );
  const hall = markers?.hall;
  const before = markers?.['door-back-room'];
  const pco = markers?.pco;
  if (!hall || !before || !pco) throw new Error('no hall/door-back-room/pco markers');

  // In the hall: the open-fronted room's reverb, the rain stops, the interior is drawn.
  await standAt(page, hall, 0);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:hall-0`);
  expect((await interiors(page))?.space).toBe('town');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().rain?.sheltered), {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(
          (id) => (window.__DS__ as unknown as Hook).interiors?.visible(id) ?? false,
          POI,
        ),
      { timeout: STATE_MS },
    )
    .toBe(true);

  // The back room starts locked (P11.10, `keys.spec`): unlocked here.
  await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as { doors?: { lock(id: string, on: boolean): void } }).doors?.lock(
        id,
        false,
      ),
    BACK_DOOR,
  );
  // Before the back-room door, facing it (the POI is turned 180°: the marker faces world +z):
  // it takes focus (the centre ray), `interact` opens it.
  await standAt(page, before, 180);
  await expect
    .poll(
      () => page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus() ?? null),
      {
        timeout: STATE_MS,
      },
    )
    .toBe(BACK_DOOR);
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect.poll(() => doorState(page, BACK_DOOR), { timeout: STATE_MS }).toBe('open');

  // Walk through: the listener is in the back room, with a room's reverb and the interior bed.
  await page.evaluate(
    async (s) => {
      const ds = window.__DS__;
      ds?.input.hold('moveForward');
      await new Promise((r) => setTimeout(r, s * 1000));
      ds?.input.release('moveForward');
    },
    CI ? 8 : 2.2,
  );
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:back-room-0`);
  expect((await interiors(page))?.space).toBe('room');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().reverb?.space), { timeout: STATE_MS })
    .toBe('room');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().ambience?.weights.interior ?? 0), {
      timeout: STATE_MS,
    })
    .toBeGreaterThan(0.9);
  const audio = await page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { doorAudio?: DoorAudioState } | undefined)?.doorAudio,
  );
  if (audio?.ready) expect(audio.played.open).toBeGreaterThanOrEqual(1);

  // The PCO booth is a room of its own.
  await standAt(page, pco, 0);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:pco-0`);
  expect((await interiors(page))?.space).toBe('room');

  test.info().annotations.push({
    type: 'dhaba',
    description: `${stats?.triangles ?? 0} triangles; door audio ${JSON.stringify(audio?.played ?? null)}`,
  });
  expect(consoleErrors).toEqual([]);
});
