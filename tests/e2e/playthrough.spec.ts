import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The first half of the game in one session (P16.8, the exit demo): New Game → the Prologue →
// Night 1 → Night 2 → Night 3's card, with no story skips (no `skipTo`, no flag set by hand, no
// sequence skipped, every broadcast played through). The hooks stand in only for the player's
// body: teleports for the walks, `setTime` for waiting out the hours (a night is 22 real minutes),
// `interaction.use` for aiming, injected input for the ears and the riddle's hold. The optional
// dangers (the morgue's pack, the Jaiswal phone's Nishi) are left off the path. Local only: long.

const CI = !!process.env.CI;
const STATE_MS = CI ? 300_000 : 90_000;
/** A story beat waits for its scenes to play out (the tape, the call, Bhola's: 90 s back to back). */
const BEAT_MS = CI ? 600_000 : 240_000;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  setTime(hhmm: string): void;
  interaction: { use(id: string): boolean; focus(): string | null };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  overlay: { close(): void };
};
type State = {
  chapter?: { started: string; holding: string | null };
  time?: { night: number };
  sequence?: { running: string | null };
  narrative?: { objectives: Record<string, string>; flags: Record<string, unknown> };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const until = async (page: Page, key: string) =>
  expect.poll(() => flag(page, key), { timeout: BEAT_MS }).toBeTruthy();
/** Stands at world (x, z) on the ground, or at `y` (an upper floor). */
const goTo = (page: Page, x: number, z: number, y?: number) =>
  ds(
    page,
    (h, px, pz, py) => {
      const ax = px as number;
      const az = pz as number;
      h.teleport([ax, (py as number | undefined) ?? h.terrain.heightAt(ax, az) + 0.05, az]);
    },
    x,
    z,
    y,
  );
/** Uses a spot once it's registered (spots come with their POI's buildings). */
const use = (page: Page, id: string) =>
  expect
    .poll(() => ds(page, (h, i) => h.interaction.use(i as string), id), { timeout: STATE_MS })
    .toBe(true);
const chapter = (page: Page, id: string) =>
  expect.poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 }).toBe(id);
/**
 * The night's 23:55 hold, then `at` (its broadcast place), ears covered through its broadcast,
 * played in full. Already standing there (`inPlace`), the hold lets go at once, unseen.
 */
async function broadcast(
  page: Page,
  night: number,
  at: readonly [number, number, number?],
  inPlace = false,
) {
  await ds(page, (h) => h.setTime('23:54'));
  if (!inPlace) {
    await expect
      .poll(async () => (await state(page)).chapter?.holding, { timeout: STATE_MS })
      .toBe('broadcast');
  }
  await ds(page, (h) => {
    h.input.hold('coverEars');
    h.radioItem.power(true);
    h.radioItem.raise(true);
  });
  await goTo(page, at[0], at[1], at[2]);
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(night);
  await until(page, `flag:n${night}.broadcast-done`);
  await ds(page, (h) => h.input.releaseAll());
}
/** The riddle: the word's channel, the Speak cue, the hold. */
async function riddle(page: Page, night: number, khz: number) {
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h, k) => h.radioItem.tune(k as number), khz);
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await until(page, `flag:n${night}.riddle-right`);
  await ds(page, (h) => h.input.releaseAll());
}

test('the first half: the Prologue, Night 1 and Night 2 with no story skips', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(CI, 'long: run locally (P16.8)');
  test.setTimeout(1_800_000);
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // The Prologue: the barricade, the truck's cassette, the dhaba's phone, Bhola, the radio, the
  // shrine on the old road, the first Nishi, sleep.
  await chapter(page, 'prologue');
  await goTo(page, -831, -692);
  await use(page, 'poi:dhaba/interactable:truck-tape');
  await goTo(page, -852, -702);
  await until(page, 'flag:prologue.arrived');
  await use(page, 'poi:dhaba/interactable:phone');
  await until(page, 'flag:prologue.bhola-talked');
  await use(page, 'poi:dhaba/item:negi-radio');
  await until(page, 'flag:prologue.radio-done');
  await goTo(page, -762.6, -689.2);
  await use(page, 'poi:sthaan-old-road/interactable:diya');
  await until(page, 'flag:prologue.shrine-lit');
  await ds(page, (h) => h.overlay.close());
  await goTo(page, -852, -703);
  await until(page, 'flag:prologue.nishi-survived');
  await use(page, 'poi:dhaba/interactable:bench');
  await chapter(page, 'n1');

  // Night 1: the gate, the fuse (Bisht's wire), the shortcut's Chudail (hidden behind the
  // woodpile), the chowk's broadcast, Riddle 1 (Naam, 612 kHz).
  await goTo(page, 59.16, 746.02);
  await until(page, 'flag:n1.gate-seen');
  await goTo(page, 0, 0);
  await use(page, 'poi:bazaar/item:fuse-wire');
  await use(page, 'poi:bazaar/interactable:fuse-box');
  await until(page, 'flag:n1.fuse-fixed');
  await ds(page, (h) => h.setTime('21:00'));
  await goTo(page, 45, 480);
  await until(page, 'flag:n1.chudail-met');
  await broadcast(page, 1, [3, 3]);
  await riddle(page, 1, 612);
  await chapter(page, 'n2');

  // Night 2: the letters, the board's call to 1986, his file at the PHC, a phone at 22:00,
  // Bhola's last call, the exchange's broadcast and his vanishing, Riddle 2 (Awaaz, 828 kHz).
  await goTo(page, 64, 54);
  await use(page, 'poi:post-exchange/interactable:sacks');
  await until(page, 'flag:n2.letters-found');
  await use(page, 'poi:post-exchange/interactable:headset');
  await use(page, 'poi:post-exchange/interactable:jack-1');
  await until(page, 'flag:n2.line-1');
  await use(page, 'poi:post-exchange/interactable:jack-23');
  await until(page, 'flag:n2.call-1986');
  await goTo(page, -435, 157.75);
  await use(page, 'poi:phc-hostel/item:vikram-file');
  await until(page, 'flag:n2.file-read');
  await ds(page, (h) => h.overlay.close());
  await ds(page, (h) => h.setTime('22:05'));
  await goTo(page, -51.35, 15);
  await use(page, 'poi:talkies/interactable:phone');
  await until(page, 'flag:n2.phone-talkies');
  await ds(page, (h) => h.setTime('23:10'));
  await goTo(page, 64, 49.5, 1.5 + 3.45);
  await use(page, 'poi:post-exchange/interactable:phone-1');
  await until(page, 'flag:n2.bhola-call');
  await broadcast(page, 2, [63.5, 48.5, 1.5 + 3.45], true);
  await until(page, 'flag:n2.bhola-gone');
  await riddle(page, 2, 828);
  await chapter(page, 'n3');
  expect((await state(page)).time?.night).toBe(3);
  expect(consoleErrors).toEqual([]);
});
