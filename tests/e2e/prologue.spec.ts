import type { Page } from '@playwright/test';
import { expect, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The Prologue (P16.1, GDD §4 "Sanket") from a real new game: the story starts at the landslide
// barricade at dusk (night 0) with the torch only and the jeep dying; past Gurnam's running truck
// (his cassette: tale 1) to the dhaba, where the PCO phone rings until it's lifted (Jaiswal);
// Bhola talks through his barred door (no key opens it); the Negis' radio from the rack, his
// rules, 1008 on the dial; the junction's shrine lit; the first Nishi (spared); sleep on the
// hall's bench, and Night 1's chapter. Teleports stand in for the walks and `interaction.use` for
// aiming; sequences are skipped once seen to start (their lasting steps apply). Placeholder voices.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 30_000;

type Hook = {
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  inventory: { add(id: string): void };
  interaction: { use(id: string): boolean };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  doors: { state(id: string): string | null };
  sequence: { skip(): void };
  overlay: { close(): void };
};
type State = {
  chapter?: { started: string; card: unknown };
  time?: { night: number };
  player?: { feet: [number, number, number] };
  sequence?: { running: string | null };
  narrative?: { objectives: Record<string, string>; flags: Record<string, unknown> };
  triggers?: { fired: string[] };
  inventory?: { tales: number; equipment: unknown; slots: unknown };
  storyLoops?: string[];
  overlay?: { open: { id: string } | null };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const objective = async (page: Page, id: string) => (await state(page)).narrative?.objectives[id];
/** Stands at world (x, z) on the ground. */
const goTo = (page: Page, x: number, z: number) =>
  ds(
    page,
    (h, px, pz) => {
      const ax = px as number;
      const az = pz as number;
      h.teleport([ax, h.terrain.heightAt(ax, az) + 0.05, az]);
    },
    x,
    z,
  );
/** Waits for a sequence to start, then skips it to its end (its lasting steps apply). */
async function sawSequence(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe(id);
  await ds(page, (h) => h.sequence.skip());
  // Its end may start the next one at once (the call's end wakes Bhola).
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .not.toBe(id);
}

test('the Prologue: the barricade, the truck, the phone, Bhola, the radio, the shrine, the Nishi, sleep', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 900_000 : 300_000);
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // A new game starts the story: night 0 at the barricade, the torch only, the jeep dying.
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('prologue');
  const start = await state(page);
  expect(start.time?.night).toBe(0);
  const [sx, , sz] = start.player?.feet ?? [0, 0, 0];
  expect(Math.hypot(sx + 735, sz + 698)).toBeLessThan(2);
  expect(JSON.stringify(start.inventory)).not.toContain('item:radio');
  await sawSequence(page, 'sequence:prologue.breakdown');
  expect((await state(page)).triggers?.fired).toContain('trigger:prologue.breakdown');
  await expect
    .poll(async () => (await state(page)).storyLoops, { timeout: STATE_MS })
    .toContain('loop:gurnam-engine');

  // Gurnam's truck, its cassette: tale 1.
  await goTo(page, -831, -692);
  await expect
    .poll(async () => (await state(page)).triggers?.fired, { timeout: STATE_MS })
    .toContain('trigger:prologue.truck');
  expect(await ds(page, (h) => h.interaction.use('poi:dhaba/interactable:truck-tape'))).toBe(true);
  await sawSequence(page, 'sequence:prologue.gurnam-tape');
  // (The debug state counts the tales; the only one this early is Gurnam's.)
  await expect
    .poll(async () => (await state(page)).inventory?.tales, { timeout: STATE_MS })
    .toBe(1);

  // The dhaba: the phone rings until lifted; Jaiswal; Bhola wakes behind his door.
  await goTo(page, -852, -702);
  await expect.poll(() => flag(page, 'flag:prologue.arrived'), { timeout: STATE_MS }).toBe(true);
  await expect
    .poll(async () => (await state(page)).storyLoops, { timeout: STATE_MS })
    .toContain('loop:dhaba-phone');
  await expect
    .poll(() => objective(page, 'objective:prologue.answer-phone'), { timeout: STATE_MS })
    .toBe('active');
  expect(await ds(page, (h) => h.interaction.use('poi:dhaba/interactable:phone'))).toBe(true);
  await expect
    .poll(async () => (await state(page)).storyLoops, { timeout: STATE_MS })
    .not.toContain('loop:dhaba-phone');
  await sawSequence(page, 'sequence:prologue.jaiswal');
  await sawSequence(page, 'sequence:prologue.bhola');
  expect(await flag(page, 'flag:prologue.bhola-talked')).toBe(true);

  // His door is barred from inside: even with its key it stays shut, and he answers the try.
  await ds(page, (h) => {
    h.inventory.add('item:key-dhaba-back-room');
    h.interaction.use('poi:dhaba/door:back-room');
  });
  await expect
    .poll(
      async () =>
        JSON.stringify(
          await page.evaluate(
            () => (window.__DS__ as unknown as { state(): { voice?: unknown } }).state().voice,
          ),
        ),
      { timeout: STATE_MS },
    )
    .toContain('line:prologue-bhola-door');
  expect(await ds(page, (h) => h.doors.state('poi:dhaba/door:back-room'))).toBe('locked');

  // The Negis' radio from the rack; Bhola's rules; 1008 on the dial.
  expect(await ds(page, (h) => h.interaction.use('poi:dhaba/item:negi-radio'))).toBe(true);
  await expect
    .poll(() => flag(page, 'flag:prologue.radio-given'), { timeout: STATE_MS })
    .toBe(true);
  await sawSequence(page, 'sequence:prologue.rules');
  await expect
    .poll(() => objective(page, 'objective:prologue.light-shrine'), { timeout: STATE_MS })
    .toBe('active');
  await ds(page, (h) => {
    h.radioItem.power(true);
    h.radioItem.tune(1008);
  });
  await sawSequence(page, 'sequence:prologue.signal');
  expect(await flag(page, 'flag:prologue.tuned')).toBe(true);

  // The old road's shrine: lit (its save choice closed unsaved).
  await goTo(page, -762.6, -689.2);
  expect(await ds(page, (h) => h.interaction.use('poi:sthaan-old-road/interactable:diya'))).toBe(
    true,
  );
  await expect.poll(() => flag(page, 'flag:prologue.shrine-lit'), { timeout: STATE_MS }).toBe(true);
  await ds(page, (h) => h.overlay.close());

  // Back to the verandah: the first Nishi, spared; then sleep.
  await goTo(page, -852, -703);
  await sawSequence(page, 'sequence:prologue.nishi');
  await expect
    .poll(() => objective(page, 'objective:prologue.rest'), { timeout: STATE_MS })
    .toBe('active');
  expect(await ds(page, (h) => h.interaction.use('poi:dhaba/interactable:bench'))).toBe(true);
  await expect.poll(() => flag(page, 'flag:prologue.done'), { timeout: STATE_MS }).toBe(true);
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n1');
  expect((await state(page)).time?.night).toBe(1);
  expect(consoleErrors).toEqual([]);
});
