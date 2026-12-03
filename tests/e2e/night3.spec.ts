import type { Page } from '@playwright/test';
import { expect, flowState, newGame, openGame, simulateOnlyOnCI, test } from './fixtures.ts';

// Night 3 at the Rawat Haveli and its baoli (P17.1, GDD §4 "Kothi"): arriving opens the prayer
// room's and the baoli's objectives; the prayer room's lock (four Devanagari wheels, the famine
// year १९०२ from the plaque) opens to the arrow keys; the pact ledger is read where it lies
// (tale 13), the payal taken, Kamini's diary (tale 12) and the other papers filed; the reels play;
// the baoli's valves let the water down a landing at a time (the barriers across the flights
// dropping); the payal and a lit diya left on her steps pacify Kamini, so the drained floor raises
// nothing; there, on 1170 kHz, the lullaby gives the Third Call rule; the broadcast reads Dinesh
// (his door stands unlocked after); Riddle 3 (Saans, 1143 kHz); dawn into Night 4. Night 3 by a
// skip, no creatures; teleports for the walks, `interaction.use` for aiming; scenes skipped once
// seen.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;
const LOAD_MS = CI ? 240_000 : 180_000;

/** `startGame` with more patience for the world's cold load (as `kaal-ghat.spec`). */
async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}

type Hook = {
  teleport(at: string | [number, number, number], o?: { yawDeg?: number }): void;
  level: { markers: Record<string, [number, number, number]> };
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  interaction: { use(id: string): boolean; focus(): string | null };
  inventory: {
    add(id: string): void;
    get(): { pouch: string[]; letters: string[]; tales: string[] };
  };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  broadcast: { finish(): void };
  sequence: { skip(): void };
  doors: { state(id: string): string };
};
type State = {
  chapter?: { started: string; holding: string | null };
  sequence?: { running: string | null };
  narrative?: { flags: Record<string, unknown>; objectives: Record<string, string> };
  overlay?: { open: string | null; subject: string | null };
  pools?: { id: string; y: number; target: number; barriersUp: number }[];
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
const until = (page: Page, key: string) =>
  expect.poll(() => flag(page, key), { timeout: STATE_MS }).toBeTruthy();
const use = (page: Page, id: string) =>
  expect
    .poll(() => ds(page, (h, i) => h.interaction.use(i as string), id), { timeout: STATE_MS })
    .toBe(true);
const overlay = async (page: Page) => (await state(page)).overlay?.open ?? null;
/** A paper opens where it's found (the document overlay); Esc puts it away. */
async function read(page: Page, id: string, doc: string): Promise<void> {
  await use(page, id);
  await expect
    .poll(async () => (await state(page)).overlay?.subject, { timeout: STATE_MS })
    .toBe(doc);
  await page.keyboard.press('Escape');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBeNull();
}
async function sawSequence(page: Page, id: string): Promise<void> {
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe(id);
  await ds(page, (h) => h.sequence.skip());
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .not.toBe(id);
}
const pool = async (page: Page) => (await state(page)).pools?.find((p) => p.id === 'pool:baoli');

test('Night 3: the lock, the ledger, the payal, the valves, the lullaby, Dinesh, Riddle 3', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 1_500_000 : 480_000);
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await start(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => h.skipTo('n3', 'dusk'));
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n3');

  // Arriving at the haveli: its objectives open.
  await ds(page, (h) => {
    h.setTime('21:00');
    h.teleport('haveli', { yawDeg: 90 });
  });
  await until(page, 'flag:n3.arrived');
  await sawSequence(page, 'sequence:n3.arrive');
  // The objectives open on the narrative's next evaluation.
  for (const id of ['objective:n3.prayer-room', 'objective:n3.baoli']) {
    await expect
      .poll(async () => (await state(page)).narrative?.objectives[id], { timeout: STATE_MS })
      .toBe('active');
  }
  expect(await ds(page, (h) => h.doors.state('poi:haveli/door:prayer'))).toBe('locked');

  // The prayer room's lock: १९०२ on its four wheels, by the arrow keys.
  await use(page, 'poi:haveli/interactable:combination-lock');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBe('lock');
  const digits = () => page.getByTestId('combination-lock').locator('output').allTextContents();
  await expect.poll(digits).toEqual(['०', '०', '०', '०']);
  for (const key of ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowRight']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('ArrowUp');
  await expect.poll(digits).toEqual(['१', '९', '०', '१']);
  expect(await flag(page, 'flag:n3.prayer-open')).toBeFalsy();
  await page.keyboard.press('ArrowUp');
  await until(page, 'flag:n3.prayer-open');
  await expect.poll(() => overlay(page), { timeout: STATE_MS }).toBeNull();
  // The world rules open it on their next tick (2 Hz, paused while the lock's overlay was up).
  await expect
    .poll(() => ds(page, (h) => h.doors.state('poi:haveli/door:prayer')), { timeout: STATE_MS })
    .not.toBe('locked');

  // In the prayer room: the ledger read where it lies, the payal, the reels; the house's papers.
  await read(page, 'poi:haveli/interactable:ledger', 'doc:pact-ledger');
  await until(page, 'flag:n3.ledger-read');
  await use(page, 'poi:haveli/item:payal');
  await expect
    .poll(async () => ((await ds(page, (h) => h.inventory.get())) as { pouch: string[] }).pouch)
    .toContain('item:payal');
  await use(page, 'poi:haveli/interactable:reel-player');
  await sawSequence(page, 'sequence:n3.reels');
  for (const [item, doc] of [
    ['station-deed', 'doc:station-deed'],
    ['kamini-diary', 'doc:kamini-diary'],
    ['bhairav-letter', 'doc:bhairav-letter'],
    ['dinesh-note', 'doc:dinesh-note'],
  ] as const) {
    await read(page, `poi:haveli/item:${item}`, doc);
  }
  await until(page, 'flag:n3.diary-read');
  const tales = ((await ds(page, (h) => h.inventory.get())) as { tales: string[] }).tales;
  expect(tales).toEqual(expect.arrayContaining(['tale:12', 'tale:13']));

  // The baoli: full, every flight's barrier up; its notice in the niche.
  await ds(page, (h) => h.teleport('baoli', { yawDeg: 0 }));
  await expect
    .poll(() => pool(page), { timeout: STATE_MS })
    .toMatchObject({
      y: 5,
      barriersUp: 3,
    });
  await read(page, 'poi:baoli/item:baoli-notice', 'doc:baoli-notice');

  // The valves, a landing at a time.
  for (const [n, level, up] of [
    [1, 3.4, 2],
    [2, 1.8, 1],
  ] as const) {
    await use(page, `poi:baoli/interactable:valve-${n}`);
    await sawSequence(page, `sequence:n3.valve-${n}`);
    await until(page, `flag:n3.valve-${n}`);
    await expect
      .poll(async () => (await pool(page))?.y ?? 99, { timeout: STATE_MS })
      .toBeLessThan(level + 0.05);
    expect((await pool(page))?.barriersUp).toBe(up);
  }

  // Her daughter's payal and a lit diya on her steps: she is pacified; the payal is given back.
  await ds(page, (h) => {
    h.inventory.add('item:diya-filled');
    h.inventory.add('item:matches');
  });
  await use(page, 'poi:baoli/interactable:offering');
  await sawSequence(page, 'sequence:n3.pacify');
  await until(page, 'flag:n3.kamini-pacified');
  expect(((await ds(page, (h) => h.inventory.get())) as { pouch: string[] }).pouch).not.toContain(
    'item:payal',
  );

  // The last valve: the floor dry, no barrier, and (pacified) nothing rises.
  await use(page, 'poi:baoli/interactable:valve-3');
  await sawSequence(page, 'sequence:n3.valve-3');
  await expect
    .poll(async () => (await pool(page))?.y ?? 99, { timeout: STATE_MS })
    .toBeLessThan(0.15);
  expect((await pool(page))?.barriersUp).toBe(0);
  expect((await state(page)).sequence?.running).not.toBe('sequence:n3.kamini-rise');

  // On the floor before the scratched numbers, 1170 kHz: the lullaby, then the Third Call rule.
  await ds(page, (h) => {
    const [x, y, z] = h.level.markers.baoli as [number, number, number];
    h.teleport([x, y + 0.06, z - 1.4], { yawDeg: 0 });
    h.radioItem.power(true);
    h.radioItem.raise(true);
    h.radioItem.tune(1170);
  });
  await until(page, 'flag:n3.lullaby-heard');
  await sawSequence(page, 'sequence:n3.third-call');

  // The broadcast at the haveli, ears covered: it reads Dinesh; his door stands unlocked after.
  expect(await ds(page, (h) => h.doors.state('poi:haveli/door:dinesh'))).toBe('locked');
  await ds(page, (h) => {
    h.radioItem.raise(false);
    h.input.hold('coverEars');
    h.setTime('23:54');
    h.teleport('haveli', { yawDeg: 90 });
  });
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(3);
  await sawSequence(page, 'sequence:n3.dinesh-taken');
  await until(page, 'flag:n3.dinesh-gone');
  await expect
    .poll(() => ds(page, (h) => h.doors.state('poi:haveli/door:dinesh')), { timeout: STATE_MS })
    .not.toBe('locked');
  await ds(page, (h) => {
    h.broadcast.finish();
    h.input.releaseAll();
  });

  // Riddle 3: Saans (1143 kHz) under the Speak cue; dawn into Night 4.
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h) => {
    h.radioItem.raise(true);
    h.radioItem.tune(1143);
  });
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await until(page, 'flag:n3.riddle-right');
  await ds(page, (h) => h.input.releaseAll());
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 })
    .toBe('n4');
  expect(consoleErrors).toEqual([]);
});
