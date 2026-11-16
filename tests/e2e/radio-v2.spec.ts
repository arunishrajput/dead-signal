import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Radio v2 (P15.6): a test beacon (antenna only, on the air with its flag) is triangulated from
// two places by sweeping the raised antenna and taking the bearing where the signal peaks; the
// bearings cross within a few tens of metres of it. A ghost broadcast in its hours plays through
// and gives its tale; the register loop is found only with the antenna raised.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 40_000;
/** The beacon: the terraces' POI (−320, −520) plus its offset (40, 25). */
const BEACON = { x: -280, z: -495 };

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number; pitchDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  inventory: { add(id: string): void; get(): { tales: string[] } };
  narrative: { setFlag(key: string, value?: boolean): void };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  setTime(hhmm: string): void;
};
type RadioState = { station: string | null; strength: number; on: boolean };
const radio = (page: Page): Promise<RadioState> =>
  page.evaluate(
    () => (window.__DS__ as unknown as { state(): { radioItem: RadioState } }).state().radioItem,
  );

/** The bearing (yaw, degrees) where the beacon's signal peaks from (x, z): coarse, then fine. */
async function peakYaw(page: Page, x: number, z: number): Promise<number> {
  return page.evaluate(
    async ([px, pz]) => {
      const ds = window.__DS__ as unknown as Hook;
      const y = ds.terrain.heightAt(px, pz) + 0.05;
      const frames = () =>
        new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      const strengthAt = async (yawDeg: number): Promise<number> => {
        ds.teleport([px, y, pz], { yawDeg });
        await frames();
        await frames();
        const ds2 = window.__DS__ as unknown as { state(): { radioItem: { strength: number } } };
        return ds2.state().radioItem.strength;
      };
      let best = 0;
      let bestS = -1;
      for (let yaw = 0; yaw < 360; yaw += 15) {
        const s = await strengthAt(yaw);
        if (s > bestS) {
          bestS = s;
          best = yaw;
        }
      }
      for (let yaw = best - 14; yaw <= best + 14; yaw += 2) {
        const s = await strengthAt(yaw);
        if (s > bestS) {
          bestS = s;
          best = yaw;
        }
      }
      return best;
    },
    [x, z] as const,
  );
}

/** Where two bearings (yaw: 0 faces −z, + turns left) from two points cross. */
function cross(
  a: { x: number; z: number; yawDeg: number },
  b: { x: number; z: number; yawDeg: number },
): { x: number; z: number } {
  const dir = (yawDeg: number) => {
    const r = (yawDeg * Math.PI) / 180;
    return { x: -Math.sin(r), z: -Math.cos(r) };
  };
  const da = dir(a.yawDeg);
  const db = dir(b.yawDeg);
  // a + t·da = b + u·db
  const det = da.x * -db.z - da.z * -db.x;
  const t = ((b.x - a.x) * -db.z - (b.z - a.z) * -db.x) / det;
  return { x: a.x + t * da.x, z: a.z + t * da.z };
}

test('radio v2: triangulate a source; a ghost broadcast gives its tale; the register loop', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'teleports across the valley; a ghost broadcast plays through');
  // A debug start (P16.1): Night 1's dusk at the dhaba, as a new game began before the Prologue.
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.inventory.add('item:radio');
    ds.radioItem.power(true);
    ds.radioItem.raise(true);
    ds.narrative.setFlag('flag:test.beacon');
    ds.radioItem.tune(1530);
    ds.input.hold('antenna');
  });

  // Triangulate from 420 m west and 380 m north of it.
  const A = { x: BEACON.x - 420, z: BEACON.z };
  const B = { x: BEACON.x, z: BEACON.z - 380 };
  const yawA = await peakYaw(page, A.x, A.z);
  const yawB = await peakYaw(page, B.x, B.z);
  expect((await radio(page)).station).toBe('station:test-beacon');
  const fix = cross({ ...A, yawDeg: yawA }, { ...B, yawDeg: yawB });
  expect(Math.hypot(fix.x - BEACON.x, fix.z - BEACON.z)).toBeLessThan(40);

  // The register loop: antenna only, from the dead tower (night 1).
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.radioItem.tune(1413);
    ds.input.releaseAll();
  });
  // Tuned, but nothing comes in without the antenna; raised, the dead tower's names do.
  await expect.poll(async () => (await radio(page)).strength, { timeout: STATE_MS }).toBe(0);
  expect((await radio(page)).station).toBe('station:register');
  await page.evaluate(() => (window.__DS__ as unknown as Hook).input.hold('antenna'));
  await expect
    .poll(async () => (await radio(page)).strength, { timeout: STATE_MS })
    .toBeGreaterThan(0);

  // A ghost broadcast: the tailor's, in the bazaar at 21:00, heard through for tale 2.
  await page.evaluate(() => {
    const ds = window.__DS__ as unknown as Hook;
    ds.input.releaseAll();
    ds.setTime('21:00');
    ds.radioItem.tune(1287);
    ds.teleport([-16, ds.terrain.heightAt(-16, 10) + 0.05, 10], { yawDeg: 0 });
  });
  await expect
    .poll(async () => (await radio(page)).station, { timeout: STATE_MS })
    .toBe('station:ghost-tailor');
  await expect
    .poll(() => page.evaluate(() => (window.__DS__ as unknown as Hook).inventory.get().tales), {
      timeout: STATE_MS,
    })
    .toContain('tale:02');
  expect(consoleErrors).toEqual([]);
});
