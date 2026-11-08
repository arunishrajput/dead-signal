import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The radio item (P11.7, GDD §7.3) at Bhola Dhaba: a tap of the radio action raises the set (its
// dial shows), a hold switches it on, the wheel tunes channel by channel to the bazaar's test
// station (1179 kHz) and its test broadcast plays through the radio with a [radio] subtitle; the
// raised antenna finds the bazaar's direction; static warns of a nearby source; ears cover.
// Renderer-independent: webgl only (like the other audio specs), CI-capable.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type RadioState = {
  on: boolean;
  raised: boolean;
  freqKhz: number;
  antenna: boolean;
  ears: boolean;
  station: string | null;
  strength: number;
  warning: number;
  line: string | null;
  audio: boolean;
};
type Hook = { radioItem?: { staticAt(x: number, z: number): void; clearStatic(): void } };

const radio = (page: Page): Promise<RadioState | undefined> =>
  page.evaluate(
    () => (window.__DS__?.state() as unknown as { radioItem?: RadioState } | undefined)?.radioItem,
  );

/** Holds an action for `ms` of page time. */
const holdFor = (page: Page, action: string, ms: number): Promise<void> =>
  page.evaluate(
    async ([a, t]) => {
      window.__DS__?.input.hold(a);
      await new Promise((r) => setTimeout(r, t));
      window.__DS__?.input.release(a);
    },
    [action, ms] as const,
  );

test('the radio: raise, switch on, tune to the test station, direction-find, static, ears', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer === 'webgpu', 'renderer-independent: audio and state');
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);
  await expect.poll(async () => (await radio(page))?.audio, { timeout: STATE_MS }).toBe(true);

  // A tap raises it: the dial shows, off.
  await page.evaluate(() => window.__DS__?.input.press('radio'));
  await expect.poll(async () => (await radio(page))?.raised, { timeout: STATE_MS }).toBe(true);
  await expect(page.getByTestId('radio-dial')).toBeVisible();
  // A hold switches it on (and leaves it raised). Page time, so a slow CI frame may need longer.
  await holdFor(page, 'radio', CI ? 4000 : 1200);
  await expect.poll(async () => (await radio(page))?.on, { timeout: STATE_MS }).toBe(true);
  expect((await radio(page))?.raised).toBe(true);

  // Twenty channels up the dial: 999 → 1179 kHz, the bazaar's test station.
  await page.evaluate(async () => {
    const frames = (n: number) =>
      new Promise<void>((r) => {
        let i = 0;
        const f = () => (++i >= n ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      });
    for (let i = 0; i < 20; i++) {
      window.__DS__?.input.press('tuneUp');
      await frames(3);
    }
  });
  await expect.poll(async () => (await radio(page))?.freqKhz, { timeout: STATE_MS }).toBe(1179);
  const tuned = await radio(page);
  expect(tuned?.station).toBe('station:test-bazaar');
  expect(tuned?.strength ?? 0).toBeGreaterThan(0);
  // Its programme plays through the radio, subtitled with the [radio] tag.
  await expect
    .poll(async () => (await radio(page))?.line ?? null, { timeout: STATE_MS })
    .toMatch(/^line:test-/);
  await expect(page.getByTestId('subtitles')).toContainText('[radio]', { timeout: STATE_MS });
  await expect(page.getByTestId('radio-dial')).toHaveAttribute('aria-label', /1179 kilohertz/);

  // The antenna: facing the bazaar (at the world's origin) beats facing away.
  const feet = await page.evaluate(() => window.__DS__?.state().player?.feet ?? null);
  if (!feet) throw new Error('no player');
  const face = async (turnDeg: number): Promise<number> => {
    await page.evaluate(
      ([f, t]) => {
        const yaw = (Math.atan2(f[0] ?? 0, f[2] ?? 0) * 180) / Math.PI + t;
        window.__DS__?.teleport([f[0] ?? 0, (f[1] ?? 0) + 0.02, f[2] ?? 0], { yawDeg: yaw });
        window.__DS__?.input.hold('antenna');
      },
      [feet, turnDeg] as const,
    );
    await expect.poll(async () => (await radio(page))?.antenna, { timeout: STATE_MS }).toBe(true);
    await page.waitForTimeout(CI ? 2000 : 300);
    const s = (await radio(page))?.strength ?? 0;
    await page.evaluate(() => window.__DS__?.input.release('antenna'));
    return s;
  };
  const toward = await face(0);
  const away = await face(180);
  expect(toward).toBeGreaterThan(away * 2);

  // A tagged source 10 m off: the static swells (proximity, not direction).
  await page.evaluate(
    ([x, z]) => (window.__DS__ as unknown as Hook).radioItem?.staticAt(x + 10, z),
    [feet[0] ?? 0, feet[2] ?? 0] as const,
  );
  await expect
    .poll(async () => (await radio(page))?.warning ?? 0, { timeout: STATE_MS })
    .toBeGreaterThan(0.5);
  await page.evaluate(() => (window.__DS__ as unknown as Hook).radioItem?.clearStatic());

  // Covering the ears.
  await page.evaluate(() => window.__DS__?.input.hold('coverEars'));
  await expect.poll(async () => (await radio(page))?.ears, { timeout: STATE_MS }).toBe(true);
  await page.evaluate(() => window.__DS__?.input.release('coverEars'));
  await expect.poll(async () => (await radio(page))?.ears, { timeout: STATE_MS }).toBe(false);

  // A hold switches it off.
  await holdFor(page, 'radio', CI ? 4000 : 1200);
  await expect.poll(async () => (await radio(page))?.on, { timeout: STATE_MS }).toBe(false);
  expect(consoleErrors).toEqual([]);
});
