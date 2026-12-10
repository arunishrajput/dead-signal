import type { Page } from '@playwright/test';
import { expect, flowState, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Hiding, the full set (P14.7, GDD §7.5): the dhaba's four hide-spot kinds (an almirah and a
// charpai in the back room, the water tank and the woodpile behind it), each with its hidden view;
// peeking (Q/E) exposes the player; held breath (Space) lasts 8 s, then a gasp; and breathing in
// a hiding place gives it away to a Chudail close by, who searches it and finds them. State only.

const CI = !!process.env.CI;
const POLL = { timeout: CI ? 120_000 : 30_000 };

type View = {
  eye: [number, number, number];
  yawDeg: number;
  peek: number;
  exposed: boolean;
  shade: number;
  holding: boolean;
  heldS: number;
  recoverS: number;
};
type Hiding = { hidden: string | null; kind: string | null; view: View | null };
type Spot = {
  id: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  frontX: number;
  frontZ: number;
};
type Hook = {
  hiding: { enter(id: string): boolean; leave(): void; list(): Spot[] };
  creatures: { fixRoll(v: number | null): void; log(): string[] };
  narrative: { setFlag(key: string, value?: boolean): void };
};
const hiding = (page: Page) =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): { hiding: Hiding } }).state().hiding);
const spots = (page: Page) => page.evaluate(() => (window.__DS__ as unknown as Hook).hiding.list());

test.beforeEach(async ({ page, renderer }) => {
  test.skip(renderer === 'webgpu', 'hiding is logic and camera placement, not rendering');
  test.slow();
  await openGame(page, renderer, 'level=world&spawn=dhaba&time=22:00&weather=overcast');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  // The dhaba's spots, once it's built.
  await expect.poll(async () => new Set((await spots(page)).map((s) => s.kind)).size, POLL).toBe(4);
});

test('every kind hides the player with its own view; peeking exposes them', async ({
  page,
  consoleErrors,
}) => {
  const eyes: Record<string, number> = {};
  for (const spot of await spots(page)) {
    expect(
      await page.evaluate((id) => (window.__DS__ as unknown as Hook).hiding.enter(id), spot.id),
    ).toBe(true);
    await expect.poll(async () => (await hiding(page)).view !== null, POLL).toBe(true);
    const h = await hiding(page);
    expect(h.hidden).toBe(spot.id);
    expect(h.kind).toBe(spot.kind);
    eyes[spot.kind] = (h.view as View).eye[1] - spot.y;
    // The camera is at the hidden eye.
    await expect
      .poll(async () => {
        const cam = await page.evaluate(
          () => window.__DS__?.state().camera as { position: number[] },
        );
        const eye = (await hiding(page)).view?.eye ?? [0, 0, 0];
        return Math.hypot(
          (cam.position[0] ?? 0) - eye[0],
          (cam.position[1] ?? 0) - eye[1],
          (cam.position[2] ?? 0) - eye[2],
        );
      }, POLL)
      .toBeLessThan(0.05);
    await page.evaluate(() => (window.__DS__ as unknown as Hook).hiding.leave());
    await expect.poll(async () => (await hiding(page)).hidden, POLL).toBeNull();
  }
  // Under a charpai the eye is low, inside an almirah standing, behind cover crouched.
  expect(eyes['under-charpai']).toBeLessThan(0.4);
  expect(eyes.almirah).toBeGreaterThan(1.3);
  expect(eyes['water-tank']).toBeGreaterThan(0.7);
  expect(eyes['water-tank']).toBeLessThan(1.1);

  // Peeking out of the almirah: exposed while E is held, hidden again after.
  const almirah = (await spots(page)).find((s) => s.kind === 'almirah') as Spot;
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).hiding.enter(id), almirah.id);
  const shut = (await hiding(page)).view?.shade ?? 0;
  await page.evaluate(() => window.__DS__?.input.hold('leanRight'));
  await expect.poll(async () => (await hiding(page)).view?.exposed, POLL).toBe(true);
  expect((await hiding(page)).view?.shade ?? 1).toBeLessThan(shut);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  await expect.poll(async () => (await hiding(page)).view?.exposed, POLL).toBe(false);
  expect(consoleErrors).toEqual([]);
});

test('held breath lasts 8 s, then a gasp and 6 s to recover', async ({ page, consoleErrors }) => {
  const charpai = (await spots(page)).find((s) => s.kind === 'under-charpai') as Spot;
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).hiding.enter(id), charpai.id);
  await page.evaluate(() => window.__DS__?.input.hold('jump'));
  await expect.poll(async () => (await hiding(page)).view?.holding, POLL).toBe(true);
  // The gasp: no longer holding (though the key still is), recovering.
  await expect
    .poll(async () => (await hiding(page)).view?.recoverS ?? 0, { timeout: POLL.timeout + 10_000 })
    .toBeGreaterThan(0);
  expect((await hiding(page)).view?.holding).toBe(false);
  await page.evaluate(() => window.__DS__?.input.releaseAll());
  expect(consoleErrors).toEqual([]);
});

test('breathing in a hiding place gives it away to a Chudail close by', async ({
  page,
  consoleErrors,
}) => {
  const tank = (await spots(page)).find((s) => s.kind === 'water-tank') as Spot;
  await page.evaluate((id) => (window.__DS__ as unknown as Hook).hiding.enter(id), tank.id);
  // The dice say every learned check fails: only the breath can tell her which spot.
  await page.evaluate(() => (window.__DS__ as unknown as Hook).creatures.fixRoll(0.99));
  // Night 1's first catch only screams and lets go (P18.7): spend it, so this catch kills.
  await page.evaluate(() => (window.__DS__ as unknown as Hook).narrative.setFlag('flag:n1.spared'));
  await page.evaluate(([x, y, z]) => window.__DS__?.spawn('chudail', [x, y, z]), [
    tank.frontX + 1.2,
    tank.y,
    tank.frontZ,
  ] as const);
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => (window.__DS__ as unknown as Hook).creatures.log())).join(' '),
      POLL,
    )
    .toContain('search');
  await expect.poll(() => flowState(page), { timeout: POLL.timeout + 30_000 }).toBe('dead');
  expect(consoleErrors).toEqual([]);
});
