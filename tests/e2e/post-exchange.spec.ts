import type { Page } from '@playwright/test';
import { POST_EXCHANGE_PREFAB } from '../../src/content/pois/post-exchange.ts';
import { INTERACTION_TUNING } from '../../src/content/tuning/interaction.ts';
import {
  expect,
  expectPlayer,
  flowState,
  LOAD_TIMEOUT_MS,
  newGame,
  openGame,
  simulateOnlyOnCI,
  test,
} from './fixtures.ts';

// The Post Office & Telephone Exchange (P16.4) at `?spawn=post-exchange`, at night in the rain:
// it's built and near when play starts, its props loaded; the public hall, the sorting room, the
// postmaster's room and the exchange upstairs are rooms (a teleport to each marker puts the camera
// in its own); the outside flight and its landing are solid underfoot; every contract marker and
// spot exists; and standing at `switchboard`, each jack is the one the use focus picks when aimed
// at (live once the interaction system knows the `jack` kind, P16's puzzle; until then from the
// prefab: in reach, nearest the view's centre by a margin, nothing of the board's in the way), as a
// phone is live now. State only (no pixel reads), so it runs on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports, colliders and room changes on software GL take a while (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const SPEC_TIMEOUT_MS = 300_000;
const POI = 'poi:post-exchange';
const JACKS = [1, 7, 14, 17, 23, 31, 36, 42, 45, 52] as const;
const MARKERS = [
  'entrance',
  'counter',
  'sorting',
  'postmaster',
  'exchange',
  'switchboard',
  'broadcast',
  'collectible-1',
  'collectible-2',
  'collectible-3',
  'collectible-4',
] as const;
const SPOTS: readonly (readonly [string, string])[] = [
  ...JACKS.map((n) => [`jack-${n}`, 'jack'] as const),
  ['headset', 'headset'],
  ['phone-1', 'phone'],
  ['phone-2', 'phone'],
  ['sacks', 'sacks'],
];

type V3 = [number, number, number];
type PoiStats = {
  poi: string;
  tier: string;
  built: boolean;
  distanceM: number;
  triangles: number;
  props: { meshes: number; missing: number } | null;
};
type Hook = {
  buildings?: {
    stats(): PoiStats[];
    poi(id: string): {
      origin: { x: number; y: number; z: number; yawDeg: number };
      rooms: { id: string }[];
      markers: Record<string, V3>;
    } | null;
    castDown(x: number, z: number, fromY?: number): { y: number; building: boolean } | null;
  };
  interaction?: {
    focus(): string | null;
    info(id: string): { point: V3 } | null;
  };
};
type InteriorsState = { room: string | null; space: string | null };

/** The interaction focus this frame (an EntityId), or null. */
const focus = (page: Page): Promise<string | null> =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus() ?? null);

const room = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interiors?: InteriorsState } | undefined)?.interiors
        ?.room ?? null,
  );

/** `startGame` with this spec's patience (as the mandir's: CI's click and first frames are slow). */
async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}

/** Stands the player at a marker's feet (no ray down: a roof is above), with a view. */
async function standAt(page: Page, at: readonly number[], yawDeg: number, pitchDeg = 0) {
  await page.evaluate(
    ([p, yaw, pitch]) =>
      window.__DS__?.teleport([p[0] ?? 0, (p[1] ?? 0) + 0.02, p[2] ?? 0], {
        yawDeg: yaw,
        pitchDeg: pitch,
      }),
    [at, yawDeg, pitchDeg] as const,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
}

/** The camera's position (the eye). */
async function eye(page: Page): Promise<V3> {
  const p = await page.evaluate(() => window.__DS__?.state().camera?.position);
  if (!p) throw new Error('no camera state');
  return p;
}

/** The view (yaw, pitch; degrees) from `from` straight at `to`: yaw 0 looks along −z. */
function aim(from: V3, to: V3): { yawDeg: number; pitchDeg: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  return {
    yawDeg: (Math.atan2(-dx, -dz) * 180) / Math.PI,
    pitchDeg: (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI,
  };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const angleDeg = (a: V3, b: V3): number =>
  (Math.acos(
    Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b)))),
  ) *
    180) /
  Math.PI;

/** Whether the segment from `p` to `q` passes through an axis-aligned box (slab test). */
function segmentHitsBox(p: V3, q: V3, min: V3, max: V3): boolean {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = (q[k] ?? 0) - (p[k] ?? 0);
    const lo = (min[k] ?? 0) - (p[k] ?? 0);
    const hi = (max[k] ?? 0) - (p[k] ?? 0);
    if (Math.abs(d) < 1e-9) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    const a = Math.min(lo / d, hi / d);
    const b = Math.max(lo / d, hi / d);
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

test('the Post Office & Exchange: built at ?spawn=post-exchange; four rooms; every jack aimable', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // The world compiles cold in each fresh worker (~20 s); CI draws in software (the mandir's
  // spec needed 5 minutes there, P10.8).
  test.slow();
  if (CI) test.setTimeout(SPEC_TIMEOUT_MS);
  await openGame(page, renderer, 'level=world&spawn=post-exchange&time=22:00&weather=rain');
  await start(page);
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

  const built = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).buildings?.poi(id),
    POI,
  );
  if (!built) throw new Error('the post office is not built');
  expect(built.origin.yawDeg).toBe(0);
  expect(built.rooms.map((r) => r.id).sort()).toEqual(
    ['office-0', 'office-1', 'postmaster-0', 'sorting-0'].map((r) => `${POI}/room:${r}`),
  );
  for (const name of MARKERS) expect(built.markers[name], `marker ${name}`).toBeDefined();
  const m = (name: (typeof MARKERS)[number]): V3 => {
    const at = built.markers[name];
    if (!at) throw new Error(`no marker ${name}`);
    return at;
  };
  const world = (p: readonly number[]): V3 => [
    built.origin.x + (p[0] ?? 0),
    built.origin.y + (p[1] ?? 0),
    built.origin.z + (p[2] ?? 0),
  ];

  // Every contract spot, by id and kind; neighbours at least 0.12 m apart.
  const spots = POST_EXCHANGE_PREFAB.interactables;
  expect(spots.map((s) => [s.id, s.kind]).sort()).toEqual([...SPOTS].map((s) => [...s]).sort());
  for (const a of spots) {
    for (const b of spots) {
      if (a.id >= b.id) continue;
      expect(len(sub(a.position, b.position)), `${a.id} to ${b.id}`).toBeGreaterThanOrEqual(0.12);
    }
  }

  // Each room is its own: the hall (the counter's public side), the sorting room, the
  // postmaster's room, and upstairs the exchange.
  for (const [marker, id] of [
    ['counter', 'office-0'],
    ['sorting', 'sorting-0'],
    ['postmaster', 'postmaster-0'],
    ['exchange', 'office-1'],
    ['switchboard', 'office-1'],
  ] as const) {
    await standAt(page, m(marker), 0);
    await expect.poll(() => room(page), { timeout: STATE_MS }).toBe(`${POI}/room:${id}`);
  }

  // On foot: the outside flight and the landing before the exchange's door are solid (a
  // building's), the landing at the exchange's floor.
  const castDown = (x: number, z: number, fromY: number) =>
    page.evaluate(
      ([cx, cz, y]) => (window.__DS__ as unknown as Hook).buildings?.castDown(cx, cz, y) ?? null,
      [x, z, fromY] as const,
    );
  const landing = await castDown(built.origin.x - 0.4, built.origin.z + 11.2, built.origin.y + 4.5);
  expect(landing?.building).toBe(true);
  expect(Math.abs((landing?.y ?? 0) - (built.origin.y + 3.4))).toBeLessThan(0.05);
  const flight = await castDown(built.origin.x - 0.4, built.origin.z + 7.95, built.origin.y + 3);
  expect(flight?.building).toBe(true);
  expect((flight?.y ?? 0) - built.origin.y).toBeGreaterThan(1.1);
  expect((flight?.y ?? 0) - built.origin.y).toBeLessThan(2.3);

  // A phone is live: from beside the exchange's desk, aimed at it, the focus is that phone.
  const phone = spots.find((s) => s.id === 'phone-1');
  if (!phone) throw new Error('no phone-1');
  const phoneAt = world(phone.position);
  await standAt(page, world([-7.2, 3.4, 6.6]), 0);
  const fromDesk = await eye(page);
  const toPhone = aim(fromDesk, phoneAt);
  await standAt(page, world([-7.2, 3.4, 6.6]), toPhone.yawDeg, toPhone.pitchDeg);
  await expect.poll(() => focus(page), { timeout: STATE_MS }).toBe(`${POI}/interactable:phone-1`);

  // At the board: each jack within reach, and the one the focus picks when aimed at.
  const board = m('switchboard');
  await standAt(page, board, 90);
  const from = await eye(page);
  const jacks = JACKS.map((n) => {
    const s = spots.find((x) => x.id === `jack-${n}`);
    if (!s) throw new Error(`no jack-${n}`);
    return { id: `jack-${n}`, at: world(s.position) };
  });
  // The board's own colliders, in the POI's frame (it stands at yaw 90: its panel box spans
  // x 0.36 m behind the panel's face, z ±0.8 m), the keyshelf's from the prefab.
  const sb = POST_EXCHANGE_PREFAB.props.find((p) => p.id === 'switchboard');
  const shelf = POST_EXCHANGE_PREFAB.colliders[0];
  if (!sb || !shelf) throw new Error('no switchboard');
  const boxes: [V3, V3][] = [
    [
      world([sb.position[0] - 0.36, sb.position[1], sb.position[2] - 0.8]),
      world([sb.position[0], sb.position[1] + 2.04, sb.position[2] + 0.8]),
    ],
    [
      world([
        shelf.center[0] - shelf.half[0],
        shelf.center[1] - shelf.half[1],
        shelf.center[2] - shelf.half[2],
      ]),
      world([
        shelf.center[0] + shelf.half[0],
        shelf.center[1] + shelf.half[1],
        shelf.center[2] + shelf.half[2],
      ]),
    ],
  ];
  const live = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).interaction?.info(id) != null,
    `${POI}/interactable:jack-1`,
  );
  for (const jack of jacks) {
    const to = sub(jack.at, from);
    expect(len(to), `${jack.id} from the switchboard marker`).toBeLessThan(
      INTERACTION_TUNING.reachM,
    );
    if (live) {
      const view = aim(from, jack.at);
      await standAt(page, board, view.yawDeg, view.pitchDeg);
      await expect
        .poll(() => focus(page), {
          timeout: STATE_MS,
        })
        .toBe(`${POI}/interactable:${jack.id}`);
      continue;
    }
    // Aimed at its point, every other spot lies at least 8° off the view's centre (the cone
    // picks the one nearest the centre), and the sight ray (stopping `sightSlackM` short) clears
    // the board's colliders.
    for (const other of spots) {
      if (other.id === jack.id) continue;
      expect(
        angleDeg(to, sub(world(other.position), from)),
        `${other.id} off ${jack.id}`,
      ).toBeGreaterThan(8);
    }
    const end = sub(jack.at, to.map((v) => (v / len(to)) * INTERACTION_TUNING.sightSlackM) as V3);
    for (const [min, max] of boxes) {
      expect(segmentHitsBox(from, end, min, max), `${jack.id}'s sight ray`).toBe(false);
    }
  }
  test.info().annotations.push({
    type: 'post-exchange',
    description: `${stats?.triangles ?? 0} triangles, ${stats?.props?.meshes ?? 0} prop meshes; jacks checked ${live ? 'live' : 'from the prefab (the jack kind is inert yet)'}`,
  });
  expect(consoleErrors).toEqual([]);
});
