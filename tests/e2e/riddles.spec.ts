import type { Page } from '@playwright/test';
import { expect, flowState, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The riddles (P15.7), every outcome in one session, their timelines sped (`riddle.start(n, 5)`;
// the 3 s hold to speak a word isn't): Night 1 right (Naam: the truth, then dawn into Night 2);
// Night 2 wrong (a tale burned, the hunt); Night 5 Meri and Uski; Haan (turning to a Nishi in the
// silence); the silence with every tale (the Third Call, answered by turning to it); and, with a
// tale short, emptiness and death.

const CI = !!process.env.CI;
const STATE_MS = CI ? 90_000 : 30_000;
const SPEED = 5;

type Hook = {
  skipTo(id: string, beat?: string): void;
  inventory: { add(id: string): void; addTale(id: string): void; get(): { tales: string[] } };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  riddle: { start(night: number, speed?: number): boolean };
  teleport(at: [number, number, number], o?: { yawDeg?: number }): void;
};
type State = {
  riddle?: { night: number; phase: string } | null;
  narrative?: { flags: Record<string, unknown> };
  chapter?: { started: string; card: { chapter: string; seq: number } | null };
  nishi?: { phase: string; lastCall: { x: number; z: number } | null };
  player?: { feet: [number, number, number]; yawDeg: number };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );

/** Skips to a chapter's beat and waits for it to start (its card): a start aborts a riddle. */
async function skip(page: Page, id: string, beat = 'late'): Promise<void> {
  const seq = (await state(page)).chapter?.card?.seq ?? 0;
  await ds(page, (h, c, b) => h.skipTo(c as string, b as string), id, beat);
  await expect
    .poll(
      async () => {
        const card = (await state(page)).chapter?.card;
        return card && card.seq > seq ? card.chapter : null;
      },
      { timeout: STATE_MS },
    )
    .toBe(id);
}

/** Asks night `n`'s riddle sped, waits for its words, tunes to `khz` and holds to speak. */
async function speak(page: Page, n: number, khz: number): Promise<void> {
  await ds(page, (h, night, speed) => h.riddle.start(night as number, speed as number), n, SPEED);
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

test('the riddles: right, wrong, Meri, Uski, Haan, the Third Call, emptiness', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  // Seven riddles in a row: past test.slow's 90 s on WebGL locally (1.5 min), far more on CI.
  test.setTimeout(CI ? 900_000 : 240_000);
  // A debug start (P16.1): Night 1's dusk at the dhaba, as a new game began before the Prologue.
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => {
    h.inventory.add('item:radio');
    h.radioItem.power(true);
    h.radioItem.raise(true);
  });
  await skip(page, 'n1');

  // Right: Naam on Night 1; the truth, then its dawn.
  await speak(page, 1, 612);
  await expect.poll(() => flag(page, 'flag:n1.riddle-right'), { timeout: STATE_MS }).toBe(true);
  await ds(page, (h) => h.input.releaseAll());
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n2');

  // Wrong: Chitthi on Night 2; a tale burns, the hunt begins.
  await ds(page, (h) => h.inventory.addTale('tale:03'));
  await skip(page, 'n2');
  await speak(page, 2, 657);
  await expect.poll(() => flag(page, 'flag:story.tales-burned'), { timeout: STATE_MS }).toBe(1);
  await ds(page, (h) => h.input.releaseAll());
  expect((await state(page)).riddle?.phase).toBe('hunt');
  expect(await ds(page, (h) => h.inventory.get().tales)).toEqual([]);

  // Night 5: Meri, then Uski.
  await skip(page, 'n5');
  await speak(page, 5, 666);
  await expect.poll(() => flag(page, 'flag:n5.final-answer'), { timeout: STATE_MS }).toBe('meri');
  await ds(page, (h) => h.input.releaseAll());
  // Each Night 5 answer reaches an ending (its dawn, the Epilogue): back to Night 5 for the next.
  await skip(page, 'n5');
  await speak(page, 5, 1224);
  await expect.poll(() => flag(page, 'flag:n5.final-answer'), { timeout: STATE_MS }).toBe('uski');
  await ds(page, (h) => h.input.releaseAll());
  await skip(page, 'n5');

  // Haan: in the silence, turn to the Nishi's call (spared: no death, the secret ending's answer).
  // (The sped Uski step may have sent a call already: wait it out, then for this one's.)
  await expect
    .poll(async () => (await state(page)).nishi?.phase, { timeout: STATE_MS })
    .not.toBe('calling');
  await ds(
    page,
    (h, speed) => {
      h.radioItem.tune(900);
      h.riddle.start(5, speed as number);
    },
    SPEED,
  );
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
  await expect.poll(() => flag(page, 'flag:n5.final-answer'), { timeout: STATE_MS }).toBe('haan');
  expect(await flowState(page)).toBe('playing');
  await skip(page, 'n5');

  // The silence with every tale: the Third Call, answered by turning round to it.
  await ds(page, (h) => {
    for (let i = 1; i <= 25; i++) h.inventory.addTale(`tale:${String(i).padStart(2, '0')}`);
  });
  expect(((await ds(page, (h) => h.inventory.get().tales)) as string[]).length).toBe(25);
  await expect
    .poll(async () => (await state(page)).nishi?.phase, { timeout: STATE_MS })
    .not.toBe('calling');
  await ds(page, (h, speed) => h.riddle.start(5, speed as number), SPEED);
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS * 2 })
    .toBe('third');
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const d = window.__DS__ as unknown as Hook & { state(): State };
    const s = d.state();
    const [x, y, z] = s.player?.feet ?? [0, 0, 0];
    d.teleport([x, y + 0.02, z], { yawDeg: (s.player?.yawDeg ?? 0) + 180 });
  });
  await expect
    .poll(() => flag(page, 'flag:n5.final-answer'), { timeout: STATE_MS })
    .toBe('silence');

  // A tale short (a wrong answer on Night 4 burns one), the silence is empty: death.
  expect(((await ds(page, (h) => h.inventory.get().tales)) as string[]).length).toBe(25);
  expect(await flowState(page)).toBe('playing');
  await skip(page, 'n4');
  await speak(page, 4, 639);
  await expect.poll(() => flag(page, 'flag:story.tales-burned'), { timeout: STATE_MS }).toBe(2);
  await ds(page, (h) => h.input.releaseAll());
  await skip(page, 'n5');
  await ds(
    page,
    (h, speed) => {
      h.radioItem.tune(900);
      h.riddle.start(5, speed as number);
    },
    SPEED,
  );
  await expect.poll(() => flowState(page), { timeout: STATE_MS * 2 }).toBe('dead');
  expect(consoleErrors).toEqual([]);
});
