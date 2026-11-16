import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// Night 1, "Shor" (P16.3, GDD §4): the relay's gate chained under the mast's blinking lights; the
// power traced to the bazaar transformer (its fuse box: burnt through without wire, the hum back
// with Bisht's fuse wire); the first Chudail on the forest shortcut (spawned, searched, gone);
// the 23:55 hold let go at the chowk, Midnight Broadcast #1 with ears covered, Bhola's reaction to
// his name, Riddle 1 answered on the dial under the prompt's Speak cue; dawn into Night 2.
// A debug start (`time=18:30`: Night 1 at the dhaba); teleports stand in for the walks and
// `interaction.use` for aiming; sequences are skipped once seen to start.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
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
  narrative?: {
    objectives: Record<string, string>;
    flags: Record<string, unknown>;
    notes: string[];
  };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
  storyLoops?: string[];
  mast?: { level: number };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const goTo = (page: Page, x: number, z: number, yawDeg?: number) =>
  ds(
    page,
    (h, px, pz, yaw) => {
      const ax = px as number;
      const az = pz as number;
      h.teleport(
        [ax, h.terrain.heightAt(ax, az) + 0.05, az],
        yaw === undefined ? {} : { yawDeg: yaw as number },
      );
    },
    x,
    z,
    yawDeg,
  );
async function sawSequence(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe(id);
  await ds(page, (h) => h.sequence.skip());
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .not.toBe(id);
}

test('Night 1: the gate, the fuse, the shortcut, the broadcast, Riddle 1', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 1_200_000 : 420_000);
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n1');
  await sawSequence(page, 'sequence:n1.dusk');
  expect((await state(page)).mast).toBeDefined();

  // The gate (the service road's end, west-south-west of the station), the CB.
  await goTo(page, 59.16, 746.02, -109);
  await expect.poll(() => flag(page, 'flag:n1.gate-seen'), { timeout: STATE_MS }).toBe(true);
  await sawSequence(page, 'sequence:n1.gate');
  await expect
    .poll(async () => (await state(page)).narrative?.objectives['objective:n1.fix-fuse'], {
      timeout: STATE_MS,
    })
    .toBe('active');

  // The transformer: burnt through without wire; Bisht's fuse wire; the hum. (Spots register with
  // their POI's buildings: at the chowk, once it's built.)
  await goTo(page, 0, 0);
  await expect
    .poll(() => ds(page, (h) => h.interaction.use('poi:bazaar/interactable:fuse-box')), {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(async () => (await state(page)).narrative?.notes, { timeout: STATE_MS })
    .toContain('note:n1.fuse-blown');
  expect(await ds(page, (h) => h.interaction.use('poi:bazaar/item:fuse-wire'))).toBe(true);
  expect(await ds(page, (h) => h.interaction.use('poi:bazaar/interactable:fuse-box'))).toBe(true);
  await sawSequence(page, 'sequence:n1.fuse');
  expect(await flag(page, 'flag:n1.fuse-fixed')).toBe(true);
  await expect
    .poll(async () => (await state(page)).storyLoops, { timeout: STATE_MS })
    .toContain('loop:transformer-hum');

  // The forest shortcut at night: the first Chudail.
  await ds(page, (h) => h.setTime('21:00'));
  await goTo(page, 45, 480, 180);
  await sawSequence(page, 'sequence:n1.chudail');
  expect(await flag(page, 'flag:n1.chudail-met')).toBe(true);

  // 23:54: the hold, then the chowk; the broadcast with ears covered; Bhola's reaction.
  await ds(page, (h) => h.setTime('23:54'));
  await expect
    .poll(async () => (await state(page)).chapter?.holding, { timeout: STATE_MS })
    .toBe('broadcast');
  await ds(page, (h) => {
    h.input.hold('coverEars');
    h.radioItem.power(true);
    h.radioItem.raise(true);
  });
  await goTo(page, 3, 3);
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(1);
  await ds(page, (h) => h.broadcast.finish());
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe('sequence:n1.bhola-name');
  await ds(page, (h) => h.input.releaseAll());

  // Riddle 1 on the dial: the prompt's Speak cue while on the word; Naam (612 kHz).
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h) => h.radioItem.tune(612));
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await expect.poll(() => flag(page, 'flag:n1.riddle-right'), { timeout: STATE_MS }).toBe(true);
  await ds(page, (h) => h.input.releaseAll());
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 })
    .toBe('n2');
  expect(consoleErrors).toEqual([]);
});
