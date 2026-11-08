import type { Page } from '@playwright/test';
import { MANDIR_PREFAB } from '../../src/content/pois/mandir.ts';
import { INTERACTION_TUNING } from '../../src/content/tuning/interaction.ts';
import { PLAYER_TUNING } from '../../src/content/tuning/player.ts';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The Bhairav Mandir (P10.6) at `?spawn=mandir`, at night in the rain: it's built and near when
// play starts, its props loaded and its boards painted; the cella is a room (its bright stone
// reverb, the interior ambience, the rain stops); its four lamps are registered; its markers are
// where scripts will look for them, and from `bells` every bell the prefab hangs on the beam is
// within the use ray's reach (the interactables P11 will ring: the game doesn't list them at
// runtime yet, so they're checked from the prefab against the built POI's origin and marker).
// State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
/** Load, the click, the first frames and the polls below, on software GL (P10.8). */
const SPEC_TIMEOUT_MS = CI ? 300_000 : 90_000;
const POI = 'poi:mandir';

type V3 = [number, number, number];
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
      origin: { x: number; y: number; z: number; yawDeg: number };
      rooms: { id: string }[];
      markers: Record<string, V3>;
    } | null;
  };
  doors?: { list(): { id: string }[] };
};

const interiors = (page: Page): Promise<InteriorsState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: InteriorsState } | undefined)?.interiors,
  );

const room = async (page: Page): Promise<string | null> => (await interiors(page))?.room ?? null;

/**
 * `startGame` with this spec's patience: on CI, at this spawn, the fixture's 60 s for the click
 * and its 30 s poll for `playing` both ran out (P10.8).
 */
async function startMandir(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}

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

test('the Bhairav Mandir: built at ?spawn=mandir; the cella is a room; the bells are in reach', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // The world compiles cold in each fresh worker (~20 s); CI draws in software.
  test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=mandir&time=22:00&weather=rain');
  await startMandir(page);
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

  // Its three boards, painted, on the shell.
  const decals = await page.evaluate(() => (window.__DS__ as unknown as Hook).buildings?.decals());
  expect(decals?.ready).toBe(true);
  expect(decals?.pois.find((p) => p.poi === POI)).toEqual({
    poi: POI,
    shell: 3,
    interior: 0,
    meshes: 1,
  });

  // One room, its four lamps (the bazaar and the dhaba are far off: these are the mandir's), no
  // doors (the doorway has no leaf).
  await expect
    .poll(async () => (await interiors(page))?.lights ?? 0, { timeout: STATE_MS })
    .toBe(4);
  const near = await interiors(page);
  // `rooms` counts every built POI's (the bazaar's too, built at the shell tier); volumes are the
  // near POIs' rooms only.
  expect(near?.volumes).toBe(1);
  expect(near?.lit).toBe(4);
  const doors = await page.evaluate(() =>
    (window.__DS__ as unknown as Hook).doors?.list().filter((d) => d.id.startsWith('poi:mandir/')),
  );
  expect(doors).toEqual([]);

  const built = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id),
    POI,
  );
  if (!built) throw new Error('the mandir is not built');
  expect(built.rooms.map((r) => r.id)).toEqual([`${POI}/room:shrine-0`]);
  for (const name of ['mandir', 'bells', 'shrine']) {
    expect(built.markers[name], `marker ${name}`).toBeDefined();
  }
  const shrine = built.markers.shrine;
  const bellsAt = built.markers.bells;
  if (!shrine || !bellsAt) throw new Error('no shrine/bells markers');

  // The bells P11 will ring: five (four on the beam, one in the cella), each `kind: 'bell'`; from
  // the `bells` marker the beam's four are within the focus reach, ahead of the eye.
  const bells = MANDIR_PREFAB.interactables.filter((i) => i.kind === 'bell');
  expect(bells.map((b) => b.id)).toEqual(['bell-1', 'bell-2', 'bell-3', 'bell-4', 'bell-5']);
  expect(built.origin.yawDeg).toBe(0);
  const [ex, ey, ez] = [bellsAt[0], bellsAt[1] + PLAYER_TUNING.body.standingEyeM, bellsAt[2]];
  // The marker faces west (yaw 90 looks along −x).
  for (const b of bells.slice(0, 4)) {
    const [bx, by, bz] = b.position;
    const dx = built.origin.x + bx - ex;
    const d = Math.hypot(dx, built.origin.y + by - ey, built.origin.z + bz - ez);
    expect(d, `${b.id} from the bells marker`).toBeLessThan(INTERACTION_TUNING.reachM);
    expect(dx, `${b.id} ahead`).toBeLessThan(-0.5);
  }

  // In the cella: the room's bright stone reverb, the interior ambience, out of the rain.
  await standAt(page, shrine, 90);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:shrine-0`);
  expect((await interiors(page))?.space).toBe('stepwell');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().reverb?.space), { timeout: STATE_MS })
    .toBe('stepwell');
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

  // Out on the platform before the bells: under the open sky, out of the room.
  await standAt(page, bellsAt, 90);
  await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(null);
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().rain?.sheltered), {
      timeout: STATE_MS,
    })
    .toBe(false);

  test.info().annotations.push({
    type: 'mandir',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes`,
  });
  expect(consoleErrors).toEqual([]);
});
