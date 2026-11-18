import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Night 2 at the post office and exchange (P16.4, P16.6, GDD §4 "Chitthiyan"): the sacks of
// letters to Aadhi Raat; the board's puzzle (a plug before the headset only clicks; with the
// headset on, line 1 is answered, then the dhaba's 23 puts 1986 through: Sharda's call, cut off);
// from 23:00 the exchange's phone rings (Bhola's last call); the hold lets go in the exchange,
// the broadcast plays with ears covered, its outro reads Bhola away mid-call; Riddle 2 (Awaaz,
// 828 kHz) under the Speak cue; dawn into Night 3. Night 2 by a skip; teleports for the walks,
// `interaction.use` for aiming; sequences skipped once seen.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;
/** The exchange's floor above the post office's pad (its POI at (70, 40)). */
const UP = 3.4;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  interaction: { use(id: string): boolean; focus(): string | null };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  broadcast: { finish(): void };
  sequence: { skip(): void };
};
type State = {
  chapter?: { started: string; holding: string | null };
  sequence?: { running: string | null };
  narrative?: { flags: Record<string, unknown>; notes: string[] };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
  storyLoops?: string[];
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const until = (page: Page, key: string) =>
  expect.poll(() => flag(page, key), { timeout: STATE_MS }).toBeTruthy();
/** Stands at the post office's local (x, z), on its ground floor or (`up`) the exchange's. */
const po = (page: Page, x: number, z: number, up = false) =>
  ds(
    page,
    (h, px, pz, py) => {
      const ground = h.terrain.heightAt(70, 40);
      h.teleport([70 + (px as number), ground + (py as number) + 0.05, 40 + (pz as number)]);
    },
    x,
    z,
    up ? UP : 0,
  );
const use = (page: Page, spot: string) =>
  expect
    .poll(
      () =>
        ds(
          page,
          (h, id) => h.interaction.use(id as string),
          `poi:post-exchange/interactable:${spot}`,
        ),
      {
        timeout: STATE_MS,
      },
    )
    .toBe(true);
async function sawSequence(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe(id);
  await ds(page, (h) => h.sequence.skip());
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .not.toBe(id);
}

test('Night 2: the letters, the board to 1986, Bhola’s last call, Riddle 2', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 1_200_000 : 420_000);
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => h.skipTo('n2', 'dusk'));
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n2');

  // The sorting room's sacks.
  await po(page, -5, 13.4);
  await use(page, 'sacks');
  await until(page, 'flag:n2.letters-found');

  // The board: a plug before the headset only clicks; the headset, line 1, then the dhaba's 23.
  await po(page, -11.73, 8.55, true);
  await use(page, 'jack-1');
  expect(await flag(page, 'flag:n2.line-1')).toBeFalsy();
  await use(page, 'headset');
  await until(page, 'flag:n2.headset');
  await use(page, 'jack-7');
  expect(await flag(page, 'flag:n2.line-1')).toBeFalsy();
  await use(page, 'jack-1');
  await until(page, 'flag:n2.line-1');
  await use(page, 'jack-23');
  await sawSequence(page, 'sequence:n2.call-1986');
  await until(page, 'flag:n2.call-1986');

  // From 23:00 the exchange's phone rings: Bhola's last call.
  await ds(page, (h) => h.setTime('23:10'));
  await expect
    .poll(async () => (await state(page)).storyLoops, { timeout: STATE_MS })
    .toContain('loop:n2-bhola-call');
  await use(page, 'phone-1');
  await sawSequence(page, 'sequence:n2.bhola-call');
  expect(await flag(page, 'flag:n2.bhola-call')).toBe(true);

  // At 23:54 in the exchange (the broadcast's place: the hold lets go at once there); the
  // broadcast with ears covered; its outro reads him away.
  await ds(page, (h) => {
    h.input.hold('coverEars');
    h.radioItem.power(true);
    h.radioItem.raise(true);
    h.setTime('23:54');
  });
  await po(page, -6.5, 8.5, true);
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(2);
  await ds(page, (h) => h.broadcast.finish());
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe('sequence:n2.bhola-gone');
  await until(page, 'flag:n2.bhola-gone');
  await ds(page, (h) => h.input.releaseAll());

  // Riddle 2: Awaaz (828 kHz) under the Speak cue; dawn into Night 3.
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h) => h.radioItem.tune(828));
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await until(page, 'flag:n2.riddle-right');
  await ds(page, (h) => h.input.releaseAll());
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 })
    .toBe('n3');
  expect(consoleErrors).toEqual([]);
});
