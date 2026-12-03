import type { Page } from '@playwright/test';
import {
  expect,
  flowState,
  LOAD_TIMEOUT_MS,
  openGame,
  simulateOnlyOnCI,
  startGame,
  test,
} from './fixtures.ts';

// The story skeleton (P15.10, Milestone M6): the Prologue (the dhaba reached, the phone answered,
// the night slept off), then each night the real way: the watch stops at 23:55, the night's
// broadcast place lets it go (a teleport stands in for the walk), the Midnight Broadcast (ears
// covered; finished early), the riddle answered right on the dial, its dawn into the next chapter;
// Night 5's broadcast ends with the autosave, and from it every ending: Meri (A, then the
// transmitter's switch), Uski (B, then the microphone; P17.5), the
// silence with every tale and the Third Call (C), Haan (the secret); each through its card and
// the credits to the title. Placeholder voices; zero console errors. On CI only the run to ending A
// (each ending alone is `endings.spec`).

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 60_000;

type Hook = {
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
  terrain: { heightAt(x: number, z: number): number };
  inventory: { add(id: string): void; addTale(id: string): void };
  interaction: { use(id: string): boolean };
  narrative: { setFlag(key: string, value?: boolean): void };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  broadcast: { finish(): void };
  save: { list(): Promise<{ slot: string }[]> };
  flowSend(action: unknown): void;
};
type State = {
  chapter?: { started: string; holding: string | null };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
  narrative?: { objectives: Record<string, string>; flags: Record<string, unknown> };
  nishi?: { phase: string; lastCall: { x: number; z: number } | null };
  player?: { feet: [number, number, number]; yawDeg: number };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const chapter = async (page: Page) => (await state(page)).chapter?.started;

/** Each night's broadcast place (the chapter's area) and its riddle's answer channel. */
const NIGHTS = [
  { n: 1, at: [3, 3], khz: 612 },
  { n: 2, at: [70, 40], khz: 828 },
  { n: 3, at: [620, 260], khz: 1143 },
  { n: 4, at: [460, -360], khz: 1323 },
] as const;
const RELAY = [100, 760] as const;

/** 23:54, the hold, then the night's place: the broadcast begins (ears covered). */
async function toBroadcast(page: Page, n: number, at: readonly [number, number]): Promise<void> {
  await ds(page, (h) => h.setTime('23:54'));
  await expect
    .poll(async () => (await state(page)).chapter?.holding, { timeout: STATE_MS })
    .toBe('broadcast');
  await ds(
    page,
    (h, x, z) => {
      h.input.hold('coverEars');
      h.teleport([x as number, h.terrain.heightAt(x as number, z as number) + 0.05, z as number]);
    },
    at[0],
    at[1],
  );
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(n);
}

/** Waits for the riddle's words, tunes to `khz` and holds to speak. */
async function answer(page: Page, khz: number): Promise<void> {
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(
    page,
    (h, k) => {
      h.radioItem.tune(k as number);
      h.input.hold('interact');
    },
    khz,
  );
}

/** The ending's card, Continue, the credits (skipped), the title. */
async function throughEnding(page: Page, id: string): Promise<void> {
  const card = page.getByTestId('ending-card');
  // Up to the prelude, the dawn and the ending's scene (C: 17 s, the card, 54 s; P17.5).
  await expect(card).toBeVisible({ timeout: STATE_MS * 3 });
  await expect(card).toHaveAttribute('data-ending', id);
  await card.getByRole('button').click();
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('credits');
  await page.keyboard.press('Escape');
  if (id === 'c') {
    await expect(page.getByTestId('post-credits')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('title');
}

/** From the title, the Night 5 autosave: its riddle is asked again. */
async function loadAuto(page: Page): Promise<void> {
  await ds(page, (h) => h.flowSend({ type: 'loadGame', slot: 'auto' }));
  const begin = page.getByRole('button', { name: /Click to begin/ });
  // A load after a long session rebuilds the scene (a first load's cost: Known Issues).
  await begin.waitFor({ timeout: LOAD_TIMEOUT_MS * 2 });
  await begin.click({ timeout: CI ? 60_000 : 10_000 });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
  await simulateOnlyOnCI(page);
  await ds(page, (h) => {
    h.radioItem.power(true);
    h.radioItem.raise(true);
  });
}

test('the story skeleton: the Prologue, five nights, every ending', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 2_400_000 : 1_200_000);
  await openGame(page, renderer, 'nocreatures');
  await startGame(page);
  await simulateOnlyOnCI(page);

  // The Prologue: at the dhaba (the trigger), the PCO phone, the night slept off. A new game
  // starts at the barricade since P16.1 (`prologue.spec` walks it): a teleport to the dhaba.
  await ds(page, (h) => {
    h.skipTo('prologue');
    h.teleport([-852, h.terrain.heightAt(-852, -702) + 0.05, -702]);
  });
  await expect.poll(() => chapter(page), { timeout: STATE_MS }).toBe('prologue');
  await expect
    .poll(async () => (await state(page)).narrative?.flags['flag:prologue.arrived'], {
      timeout: STATE_MS,
    })
    .toBe(true);
  // The phone answers an open objective only (events never finish one that isn't open yet).
  await expect
    .poll(
      async () => (await state(page)).narrative?.objectives['objective:prologue.answer-phone'],
      { timeout: STATE_MS },
    )
    .toBe('active');
  await expect
    .poll(() => ds(page, (h) => h.interaction.use('poi:dhaba/interactable:phone')), {
      timeout: STATE_MS,
    })
    .toBe(true);
  await expect
    .poll(
      async () => (await state(page)).narrative?.objectives['objective:prologue.answer-phone'],
      {
        timeout: STATE_MS,
      },
    )
    .toBe('done');
  await ds(page, (h) => {
    // Bhola's transistor (P16 gives it in the scene).
    h.inventory.add('item:radio');
    h.radioItem.power(true);
    h.radioItem.raise(true);
    h.narrative.setFlag('flag:prologue.done');
  });
  await expect.poll(() => chapter(page), { timeout: STATE_MS }).toBe('n1');

  // Nights 1–4: the hold, the broadcast, the riddle, the dawn.
  for (const night of NIGHTS) {
    await toBroadcast(page, night.n, night.at);
    await ds(page, (h) => h.broadcast.finish());
    await ds(page, (h) => h.input.releaseAll());
    await answer(page, night.khz);
    await expect
      .poll(async () => (await state(page)).narrative?.flags[`flag:n${night.n}.riddle-right`], {
        timeout: STATE_MS,
      })
      .toBe(true);
    await ds(page, (h) => h.input.releaseAll());
    await expect.poll(() => chapter(page), { timeout: STATE_MS }).toBe(`n${night.n + 1}`);
  }

  // Night 5: the broadcast at the relay station; every tale gathered by its end; the autosave.
  await toBroadcast(page, 5, RELAY);
  await ds(page, (h) => {
    for (let i = 1; i <= 25; i++) h.inventory.addTale(`tale:${String(i).padStart(2, '0')}`);
    h.broadcast.finish();
    h.input.releaseAll();
  });
  await expect
    .poll(
      async () => ((await ds(page, (h) => h.save.list())) as { slot: string }[]).map((s) => s.slot),
      {
        timeout: STATE_MS,
      },
    )
    .toContain('auto');

  // Ending A: Meri; then (P17.5) the transmitter's switch while the tower reads his name.
  await answer(page, 666);
  await expect
    .poll(async () => (await state(page)).narrative?.objectives['objective:n5.sabotage'], {
      timeout: STATE_MS,
    })
    .toBe('active');
  await ds(page, (h) => h.interaction.use('poi:relay-station/interactable:transmitter'));
  await throughEnding(page, 'a');
  if (CI) return;

  // Ending B: Uski, from the autosave; then (P17.5) the new names read into her microphone.
  await loadAuto(page);
  await answer(page, 1224);
  await expect
    .poll(async () => (await state(page)).narrative?.objectives['objective:n5.names'], {
      timeout: STATE_MS,
    })
    .toBe('active');
  await ds(page, (h) => h.interaction.use('poi:relay-station/interactable:mic'));
  await throughEnding(page, 'b');

  // Ending C: the silence (every tale in the save), the Third Call answered.
  await loadAuto(page);
  await ds(page, (h) => h.radioItem.tune(900));
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS * 2 })
    .toBe('third');
  await page.waitForTimeout(10_000);
  await page.evaluate(() => {
    const d = window.__DS__ as unknown as Hook & { state(): State };
    const s = d.state();
    const [x, y, z] = s.player?.feet ?? [0, 0, 0];
    d.teleport([x, y + 0.02, z], { yawDeg: (s.player?.yawDeg ?? 0) + 180 });
  });
  await throughEnding(page, 'c');

  // The secret ending: in the silence, turn to the Nishi.
  await loadAuto(page);
  await ds(page, (h) => h.radioItem.tune(900));
  await expect
    .poll(async () => (await state(page)).nishi?.phase, { timeout: STATE_MS })
    .toBe('calling');
  await page.evaluate(() => {
    const d = window.__DS__ as unknown as Hook & { state(): State };
    const s = d.state();
    const [x, y, z] = s.player?.feet ?? [0, 0, 0];
    const c = s.nishi?.lastCall ?? { x, z };
    d.teleport([x, y + 0.02, z], { yawDeg: (Math.atan2(-(c.x - x), -(c.z - z)) * 180) / Math.PI });
  });
  await throughEnding(page, 'secret');
  expect(consoleErrors).toEqual([]);
});
