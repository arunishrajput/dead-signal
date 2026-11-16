import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The story's triggers (P15.2): walking up to the relay station's gate jots its note (enter);
// from the bazaar at night, looking at the mast's top for a second jots another (look-at); 23:10
// on Night 1 jots the ear rule (a time window). Each fires once and is recorded for the save.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 20_000;
const RELAY = [100, 760] as const;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number; pitchDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  setTime(hhmm: string): void;
};
type Story = { narrative?: { notes: string[] }; triggers?: { fired: string[] } };

const story = (page: Page): Promise<Story | undefined> =>
  page.evaluate(() => window.__DS__?.state() as unknown as Story | undefined);
const notes = async (page: Page): Promise<string[]> => (await story(page))?.narrative?.notes ?? [];

test('triggers: an area, a look and an hour move the story', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  // A debug start (P16.1): Night 1's dusk at the dhaba, as a new game began before the Prologue.
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // Enter: the gate (P16.3: where the service road reaches the pad, west-south-west of it).
  await page.evaluate(([x, z]) => {
    const ds = window.__DS__ as unknown as Hook;
    const gx = x - 40.84;
    const gz = z - 13.98;
    ds.teleport([gx, ds.terrain.heightAt(gx, gz) + 0.05, gz], { yawDeg: -109 });
  }, RELAY);
  await expect.poll(() => notes(page), { timeout: STATE_MS }).toContain('note:n1.gate-chained');

  // Look-at: the mast's top (60 m up) from the bazaar's chowk, at 21:00.
  await page.evaluate(([rx, rz]) => {
    const ds = window.__DS__ as unknown as Hook;
    ds.setTime('21:00');
    const feet = ds.terrain.heightAt(0, 0);
    const dx = rx;
    const dz = rz;
    const dy = ds.terrain.heightAt(rx, rz) + 60 - (feet + 1.62);
    const yawDeg = (Math.atan2(-dx, -dz) * 180) / Math.PI;
    const pitchDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
    ds.teleport([0, feet + 0.05, 0], { yawDeg, pitchDeg });
  }, RELAY);
  await expect.poll(() => notes(page), { timeout: STATE_MS }).toContain('note:n1.mast-lights');

  // Time: 23:10 on Night 1.
  await page.evaluate(() => (window.__DS__ as unknown as Hook).setTime('23:10'));
  await expect.poll(() => notes(page), { timeout: STATE_MS }).toContain('note:any.ears');

  const fired = (await story(page))?.triggers?.fired ?? [];
  expect(fired).toEqual(
    expect.arrayContaining([
      'trigger:n1.relay-gate',
      'trigger:n1.mast-lights',
      'trigger:n1.ears-rule',
    ]),
  );
  expect(consoleErrors).toEqual([]);
});
