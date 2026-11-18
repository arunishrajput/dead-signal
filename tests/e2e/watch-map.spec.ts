import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The wristwatch and Bhola's map (P11.8, GDD §11) at Bhola Dhaba: T raises the watch with the
// game's time in its label (and it stops at the 23:55 hold), T again lowers it; M brings up the
// map over the live world, the dhaba (the spawn, within reach) already pencilled in and the player
// placed there; 200 m from any place the map can't place them; with every place found, every
// place is written on it; M again puts it away. State and DOM only: CI-capable.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;

type MapView = {
  discovered: string[];
  here: string | null;
  player: { x: number; z: number; yawDeg: number } | null;
};
type WatchView = { raised: boolean; minuteOfDay: number; held: boolean };
type Extra = {
  map?: { discoverAll(): void };
  state(): { map?: MapView; watch?: WatchView; overlay?: { open: string | null } };
};

const extra = (page: Page) =>
  page.evaluate(() => {
    const s = (window.__DS__ as unknown as Extra | undefined)?.state();
    return { map: s?.map, watch: s?.watch, overlay: s?.overlay?.open ?? null };
  });

const press = (page: Page, action: string): Promise<void> =>
  page.evaluate((a) => window.__DS__?.input.press(a), action);

test('the watch shows the game time and the hold; the map places you only by a landmark', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // A debug start (P16.1): Night 1, whose broadcast is at the chowk (the hold holds at the dhaba).
  await openGame(page, renderer, 'level=world&spawn=dhaba&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded, STATE_MS);

  // The watch: the clock stopped at 22:00, so its label can be read exactly.
  await page.evaluate(() => {
    window.__DS__?.time.scale(0);
    window.__DS__?.setTime('22:00');
  });
  const watch = page.getByTestId('watch');
  await expect(watch).toHaveCount(0);
  await press(page, 'watch');
  await expect
    .poll(async () => (await extra(page)).watch?.raised, { timeout: STATE_MS })
    .toBe(true);
  await expect(watch).toBeVisible();
  await expect(watch).toHaveAttribute('aria-label', 'Watch: 22:00', { timeout: STATE_MS });
  // Run into the broadcast hold: the clock stands at 23:55 and the watch says so.
  await page.evaluate(() => {
    window.__DS__?.setTime('23:54');
    window.__DS__?.time.scale(600);
  });
  await expect.poll(async () => (await extra(page)).watch?.held, { timeout: STATE_MS }).toBe(true);
  await expect(watch).toHaveAttribute('aria-label', /^Watch: 23:55\. .*stopped/, {
    timeout: STATE_MS,
  });
  await expect(watch).toHaveAttribute('data-held', 'true');
  // T again lowers it.
  await press(page, 'watch');
  await expect
    .poll(async () => (await extra(page)).watch?.raised, { timeout: STATE_MS })
    .toBe(false);
  await expect(watch).toHaveCount(0);

  // The map over the live world: the dhaba found, the player placed there.
  const map = page.getByTestId('bhola-map');
  await press(page, 'map');
  await expect.poll(async () => (await extra(page)).overlay, { timeout: STATE_MS }).toBe('map');
  await expect(map).toBeVisible();
  await expect
    .poll(async () => (await extra(page)).map?.here, { timeout: STATE_MS })
    .toBe('poi:dhaba');
  const dhaba = map.locator('[data-testid="map-place"][data-place="poi:dhaba"]');
  await expect(dhaba).toHaveAttribute('data-found', 'true');
  await expect(dhaba.getByTestId('map-pencil')).toHaveCount(1);
  await expect(map.getByTestId('map-player')).toHaveCount(1);
  await expect(map).toHaveAttribute('aria-label', /1 of \d+ places found\. You are by/);
  // Bhola's own five are inked from the start, found or not.
  await expect(map.getByTestId('map-ink')).toHaveCount(5);

  // 200 m off any place: no mark, and the map says it can't place you.
  const far: [number, number] = [-700, -560];
  await page.evaluate(([x, z]) => {
    const y = window.__DS__?.terrain.heightAt(x, z) ?? 0;
    window.__DS__?.teleport([x, y + 0.3, z], { yawDeg: 0 });
  }, far);
  await expect.poll(async () => (await extra(page)).map?.here, { timeout: STATE_MS }).toBeNull();
  await expect(map.getByTestId('map-player')).toHaveCount(0, { timeout: STATE_MS });
  await expect(map).toHaveAttribute('aria-label', /can't tell where you are/);

  // Every place found: every place written on the sheet.
  await page.evaluate(() => (window.__DS__ as unknown as Extra | undefined)?.map?.discoverAll());
  const total = await page.evaluate(
    () => (window.__DS__ as unknown as Extra | undefined)?.state().map?.discovered.length ?? 0,
  );
  expect(total).toBeGreaterThan(10);
  await expect(map.locator('[data-testid="map-place"][data-found="true"]')).toHaveCount(total, {
    timeout: STATE_MS,
  });
  await expect(map.getByTestId('map-pencil')).toHaveCount(total);
  await expect(map).toHaveAttribute('aria-label', new RegExp(`${total} of ${total} places found`));

  // M again puts it away.
  await press(page, 'map');
  await expect.poll(async () => (await extra(page)).overlay, { timeout: STATE_MS }).toBeNull();
  await expect(map).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
