import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Hinged doors (P10.4) at Bhola Dhaba (P10.6), the default spawn: the back room's shut door stops
// the player in the hall, `interact` while facing it opens it (it has focus), it swings away and the
// player walks through; used from inside it swings shut; locked (`lock`), it rattles and stays
// shut; the PCO booth's stands open; the events arrive in order and the sounds play (the back
// room's door always creaks). The bazaar's chemist starts locked (`bazaar.spec`). State only (no
// pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and walks on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const FRONT = 'poi:dhaba/door:back-room';
const OPEN = 'poi:dhaba/door:pco';

/** `__DS__.doors.list()` (game/world/door-system.ts); not in the fixtures' hook type. */
type DoorInfo = {
  id: string;
  state: 'closed' | 'opening' | 'open' | 'closing' | 'locked';
  angleDeg: number;
  body: 'none' | 'active' | 'parked';
  hinge: [number, number, number];
  outward: [number, number, number];
  center: [number, number, number];
};
type DoorsHook = {
  list(): DoorInfo[];
  state(id: string): DoorInfo['state'] | null;
  use(id: string): string | null;
  lock(id: string, on: boolean): void;
};
type DoorsState = { bodies: number; log: string[]; uses: number };
type DoorAudioState = {
  ready: boolean;
  played: Record<'open' | 'close' | 'slam' | 'locked' | 'creak', number>;
};
type Hook = {
  doors?: DoorsHook;
  interaction?: { focus(): string | null };
  buildings?: { castDown(x: number, z: number, fromY?: number): { y: number } | null };
};

const doorsState = (page: Page): Promise<DoorsState | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { doors?: DoorsState } | undefined)?.doors,
  );

const doorAudio = (page: Page): Promise<DoorAudioState | null | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { doorAudio?: DoorAudioState } | undefined)?.doorAudio,
  );

const door = async (page: Page, id: string): Promise<DoorInfo> => {
  const d = await page.evaluate(
    (doorId) =>
      (window.__DS__ as unknown as Hook).doors?.list().find((x) => x.id === doorId) ?? null,
    id,
  );
  if (!d) throw new Error(`no door ${id}`);
  return d;
};

/** Signed distance of the feet from the door's plane, + outside. */
const outside = (d: DoorInfo, feet: readonly number[]): number =>
  ((feet[0] ?? 0) - d.hinge[0]) * d.outward[0] + ((feet[2] ?? 0) - d.hinge[2]) * d.outward[2];

/** Stands the player `m` out from the door's middle (negative: inside), facing it. */
async function standBefore(page: Page, d: DoorInfo, m: number): Promise<void> {
  await page.evaluate(
    ([c, o, dist]) => {
      const ds = window.__DS__ as unknown as Hook & NonNullable<typeof window.__DS__>;
      const x = c[0] + o[0] * dist;
      const z = c[2] + o[2] * dist;
      // The door's middle is on its floor: cast from 1.5 m up, under every ceiling.
      const floor = ds.buildings?.castDown(x, z, c[1] + 1.5)?.y ?? c[1];
      // Yaw 0 faces −z, positive turns left: facing (−sin yaw, −cos yaw) = −outward × sign(dist).
      const s = Math.sign(dist);
      const yawDeg = (Math.atan2(o[0] * s, o[2] * s) * 180) / Math.PI;
      ds.teleport([x, floor + 0.02, z], { yawDeg, pitchDeg: 0 });
    },
    [d.center, d.outward, m] as const,
  );
}

/**
 * Holds forward for `seconds` (real time, in the page) and returns the feet's least and last
 * signed distance from the door's plane over the walk.
 */
async function walk(
  page: Page,
  d: DoorInfo,
  seconds: number,
): Promise<{ min: number; last: number }> {
  const feet = await page.evaluate(async (s) => {
    const ds = window.__DS__;
    const samples: number[][] = [];
    ds?.input.hold('moveForward');
    const until = performance.now() + s * 1000;
    while (performance.now() < until) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const f = ds?.state().player?.feet;
      if (f) samples.push([...f]);
    }
    ds?.input.release('moveForward');
    return samples;
  }, seconds);
  const distances = feet.map((f) => outside(d, f));
  return { min: Math.min(...distances), last: distances.at(-1) ?? Number.NaN };
}

test('a shut door blocks, interact opens it, the player walks through; locked it stays shut', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  // Every door of the POI has its body (the POI is near; nothing else is built).
  await expect
    .poll(async () => (await doorsState(page))?.bodies ?? 0, { timeout: STATE_MS })
    .toBe(2);
  // The back room starts locked (P11.10: its key is in the PCO booth, `keys.spec`); unlocked here.
  expect((await door(page, FRONT)).state).toBe('locked');
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.lock(id, false), FRONT);
  const front = await door(page, FRONT);
  expect(front.state).toBe('closed');
  expect((await door(page, OPEN)).state).toBe('open');

  // Walking at the shut door from the hall: the feet stop short of its plane.
  await standBefore(page, front, 1.5);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const blocked = await walk(page, front, CI ? 6 : 2.5);
  expect(blocked.last).toBeLessThan(0.6);
  expect(blocked.min).toBeGreaterThan(0.25);

  // Facing it within reach it takes focus (P11.1's centre ray); `interact` opens it: away from
  // the player, into the room.
  await standBefore(page, front, 1.4);
  await expect
    .poll(
      () => page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus() ?? null),
      {
        timeout: STATE_MS,
      },
    )
    .toBe(FRONT);
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect
    .poll(async () => (await door(page, FRONT)).state, { timeout: STATE_MS })
    .toBe('open');
  expect((await doorsState(page))?.uses).toBe(1);

  // Through it, well inside (clear of the leaf's sweep; the charpai stops the walk).
  await standBefore(page, front, 1.2);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  const through = await walk(page, front, CI ? 8 : 2.2);
  expect(through.last).toBeLessThan(-1.3);

  // Used from inside it swings shut, with `door:closed` as it meets the frame.
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.use(id), FRONT);
  await expect
    .poll(async () => (await door(page, FRONT)).state, { timeout: STATE_MS })
    .toBe('closed');

  // Locked while shut, it rattles and stays shut; the booth's door still stands open.
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.lock(id, true), FRONT);
  expect((await door(page, FRONT)).state).toBe('locked');
  expect(
    await page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.use(id), FRONT),
  ).toBe('locked');
  await page.waitForTimeout(1000);
  expect((await door(page, FRONT)).state).toBe('locked');
  expect((await door(page, FRONT)).angleDeg).toBe(0);
  expect((await door(page, OPEN)).state).toBe('open');

  // The events, in order; and the sounds they played (when the page has audio).
  expect((await doorsState(page))?.log).toEqual([
    `door:opened ${FRONT}`,
    `door:closed ${FRONT}`,
    `door:locked ${FRONT}`,
  ]);
  const audio = await doorAudio(page);
  if (audio?.ready) {
    expect(audio.played.open).toBe(1);
    expect(audio.played.creak).toBe(1);
    expect(audio.played.close).toBe(1);
    expect(audio.played.locked).toBe(1);
  }
  test.info().annotations.push({
    type: 'doors',
    description: `blocked at ${blocked.min.toFixed(3)} m from the plane; through to ${through.last.toFixed(2)} m; audio ${JSON.stringify(audio?.played ?? null)}`,
  });
  expect(consoleErrors).toEqual([]);
});
