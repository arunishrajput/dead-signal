import type { Page } from '@playwright/test';
import {
  expect,
  expectPlayer,
  flowState,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 120_000 : 30_000, intervals: [250, 500, 1_000] };
const PACK = 5;
/** The beam freezes one for this long (PISHACH_TUNING.beamFreezeS). */
const FREEZE_S = 3;
/**
 * Loading the open world can outlast `startGame`'s 60 s locally while other sessions share the
 * GPU (the default spawn took 63 s too); this spec waits longer before Click to begin.
 */
const LOAD_MS = CI ? 240_000 : 180_000;

async function startWorld(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_MS });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: CI ? 90_000 : 10_000 }).toBe('playing');
}

type Member = {
  id: string;
  kind: string;
  state: string;
  pos: [number, number, number];
  speedMps: number;
};
type PackInfo = { radiusM: number; members: { id: string; status: string }[] };
/** The hooks this spec uses beyond `fixtures.ts`'s typed ones. */
type Hooks = {
  pishach?: { packs(): PackInfo[]; freezes(): { id: string; atS: number }[] };
  director?: { lock(on: boolean): void };
  creatures: { list(): Member[]; stun(id: string, seconds?: number): boolean };
  state(): {
    flow?: string;
    sim?: { elapsedS: number };
    player?: { feet: [number, number, number] };
    wound?: { wounded: boolean };
  };
};

/** The pack round the player: how many hold the ring, how far round they spread, how far off. */
const ring = (page: Page) =>
  page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hooks;
    const feet = ds.state().player?.feet;
    const pack = ds.pishach?.packs()[0];
    if (!feet || !pack) return null;
    const members = ds.creatures.list().filter((c) => c.kind === 'pishach');
    const ringed = members.filter((c) => c.state === 'encircle');
    const bearings = members
      .map((c) => (Math.atan2(c.pos[0] - feet[0], c.pos[2] - feet[2]) * 180) / Math.PI)
      .sort((a, b) => a - b);
    let widestGap = 0;
    for (let i = 0; i < bearings.length; i++) {
      const a = bearings[i] as number;
      const b =
        i + 1 < bearings.length ? (bearings[i + 1] as number) : (bearings[0] as number) + 360;
      widestGap = Math.max(widestGap, b - a);
    }
    const dists = members.map((c) => Math.hypot(c.pos[0] - feet[0], c.pos[2] - feet[2]));
    return {
      members: members.length,
      packs: ds.pishach?.packs().length ?? 0,
      ringed: ringed.length,
      spreadDeg: bearings.length > 1 ? 360 - widestGap : 0,
      maxDistM: Math.max(...dists),
      radiusM: pack.radiusM,
    };
  });

const member = (page: Page, id: string) =>
  page.evaluate((cid) => {
    const ds = window.__DS__ as unknown as Hooks;
    const c = ds.creatures.list().find((m) => m.id === cid);
    return c ? { state: c.state, speedMps: c.speedMps, simS: ds.state().sim?.elapsedS ?? 0 } : null;
  }, id);

/**
 * BUILD_PLAN P14.4 (GDD §8.2): a pack of five at Kaal Ghat at night encircles the player (members
 * on every side within the ring), the focus beam held on one freezes it for 3 s (and only it), and
 * their blows wound, then kill. State-only: positions, the brains' states, the wound and the flow.
 */
test('a Pishach pack encircles, the focus beam freezes one, a blow wounds and a second kills', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the open world loads cold; CI simulates in software');
  // The load's own wait (`LOAD_MS`) plus the pack's ~30 s of play.
  test.setTimeout(LOAD_MS + (CI ? 360_000 : 90_000));
  await openGame(page, renderer, 'level=world&spawn=kaal-ghat&time=22:00&weather=clear');
  await startWorld(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, CI ? 60_000 : 15_000);
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hooks & { time: { scale(v: number): void } };
    ds.director?.lock(true);
    ds.time.scale(0);
    window.__DS__?.nav.want(true);
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const feet = window.__DS__?.state().player?.feet;
          return feet ? (window.__DS__?.nav.ready(feet[0], feet[2] - 12) ?? false) : false;
        }),
      POLL,
    )
    .toBe(true);

  // Five, 12 m off up the bank: spawned together, they make one pack with one alpha.
  const ids = await page.evaluate((n) => {
    const feet = window.__DS__?.state().player?.feet;
    if (!feet) return [];
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const id = window.__DS__?.spawn('pishach', [feet[0] - 4 + i * 2, feet[1], feet[2] - 12]);
      if (id) out.push(id);
    }
    return out;
  }, PACK);
  expect(ids).toHaveLength(PACK);

  // They encircle: on every side (spread over at least half the compass), within the ring.
  await expect
    .poll(async () => {
      const r = await ring(page);
      return (
        !!r && r.packs === 1 && r.ringed >= 3 && r.spreadDeg >= 180 && r.maxDistM <= r.radiusM + 3
      );
    }, POLL)
    .toBe(true);
  const encircled = await ring(page);
  expect(encircled?.members).toBe(PACK);

  // The beam on the nearest ringed one; the rest held for the test so none strikes meanwhile.
  const target = await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hooks;
    const feet = ds.state().player?.feet;
    if (!feet) return null;
    const near = ds.creatures
      .list()
      .filter((c) => c.kind === 'pishach' && c.state === 'encircle')
      .sort(
        (a, b) =>
          Math.hypot(a.pos[0] - feet[0], a.pos[2] - feet[2]) -
          Math.hypot(b.pos[0] - feet[0], b.pos[2] - feet[2]),
      )[0];
    if (!near) return null;
    for (const c of ds.creatures.list()) if (c.id !== near.id) ds.creatures.stun(c.id, 6);
    const dx = near.pos[0] - feet[0];
    const dz = near.pos[2] - feet[2];
    window.__DS__?.teleport(feet, { yawDeg: (Math.atan2(-dx, -dz) * 180) / Math.PI, pitchDeg: -6 });
    window.__DS__?.input.press('flashlight');
    window.__DS__?.input.hold('focusBeam');
    return near.id;
  });
  expect(target).toBeTruthy();
  const tid = target as string;
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window.__DS__ as unknown as Hooks).pishach?.freezes().map((f) => f.id),
        ),
      POLL,
    )
    .toContain(tid);
  await page.evaluate(() => window.__DS__?.input.release('focusBeam'));
  // Frozen (rigid, speed 0) for the beam's 3 s of sim time, then free.
  const samples: { state: string; speedMps: number; simS: number }[] = [];
  await expect
    .poll(
      async () => {
        const m = await member(page, tid);
        if (m) samples.push(m);
        return m?.state !== 'freeze' && samples.some((s) => s.state === 'freeze');
      },
      { ...POLL, intervals: [100] },
    )
    .toBe(true);
  const frozen = samples.filter((s) => s.state === 'freeze');
  const heldS = (frozen.at(-1)?.simS ?? 0) - (frozen[0]?.simS ?? 0);
  expect(heldS).toBeGreaterThan(FREEZE_S - 0.8);
  expect(heldS).toBeLessThan(FREEZE_S + 0.5);
  expect(Math.max(...frozen.map((s) => s.speedMps))).toBeLessThan(0.05);
  // Only the one in the beam froze.
  const freezes = await page.evaluate(() =>
    (window.__DS__ as unknown as Hooks).pishach?.freezes().map((f) => f.id),
  );
  expect(freezes).toEqual([tid]);

  // Their blows: the first wounds, a second while wounded kills (GDD §7.7).
  await expect
    .poll(() => page.evaluate(() => (window.__DS__ as unknown as Hooks).state().wound?.wounded), {
      ...POLL,
      timeout: CI ? 180_000 : 30_000,
    })
    .toBe(true);
  expect(await page.evaluate(() => window.__DS__?.state().flow)).toBe('playing');
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().flow), {
      ...POLL,
      timeout: CI ? 180_000 : 30_000,
    })
    .toBe('dead');
  expect(consoleErrors).toEqual([]);
});
