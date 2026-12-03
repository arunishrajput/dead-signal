import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Night 2 at the PHC (P16.5, GDD §4 "Chitthiyan"): his own file on the records room's table
// (read: RECOVERED, his muttered line, the flag), and inside the morgue at night the Pishach come
// round it from behind (three spawned, the beam's hint; gone when the sequence ends). Night 2 by a
// skip; teleports for the walks, `interaction.use` for aiming; the sequence skipped once its pack
// is in. Not `?nocreatures` (that holds the story's spawns too, P17.7): the test build's Director
// starts locked, so only the story spawns.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  interaction: { use(id: string): boolean };
  overlay: { close(): void };
  sequence: { skip(): void };
};
type State = {
  chapter?: { started: string };
  sequence?: { running: string | null };
  narrative?: { flags: Record<string, unknown> };
  creatures?: { list: { kind: string }[] };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
/** The PHC's POI (−420, 150) plus a local offset (its frame is unturned). */
const phc = (page: Page, x: number, z: number, y?: number) =>
  ds(
    page,
    (h, px, pz, py) => {
      const wx = -420 + (px as number);
      const wz = 150 + (pz as number);
      const ground = h.terrain.heightAt(-420, 150);
      h.teleport([wx, (py as number | undefined) ?? ground + 0.05, wz]);
    },
    x,
    z,
    y,
  );

test('Night 2 at the PHC: his file, and the Pishach at the morgue', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 900_000 : 300_000);
  await openGame(page, renderer, 'time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => h.skipTo('n2', 'dusk'));
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n2');

  // The records room: his file (its spot registers with the PHC's buildings).
  await phc(page, -15, 7.75);
  await expect
    .poll(() => ds(page, (h) => h.interaction.use('poi:phc-hostel/item:vikram-file')), {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(async () => (await state(page)).narrative?.flags['flag:n2.file-read'], {
      timeout: STATE_MS,
    })
    .toBe(true);
  await ds(page, (h) => h.overlay.close());

  // The morgue at night: the pack comes round it.
  await ds(page, (h) => h.setTime('21:00'));
  await phc(page, -18, 23.5);
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe('sequence:n2.morgue');
  await expect
    .poll(
      async () =>
        (await state(page)).creatures?.list.filter((c) => c.kind === 'pishach').length ?? 0,
      { timeout: STATE_MS },
    )
    .toBe(3);
  await ds(page, (h) => h.sequence.skip());
  await expect
    .poll(async () => (await state(page)).narrative?.flags['flag:n2.morgue-done'], {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(
      async () =>
        (await state(page)).creatures?.list.filter((c) => c.kind === 'pishach').length ?? 0,
      { timeout: STATE_MS },
    )
    .toBe(0);
  expect(consoleErrors).toEqual([]);
});
