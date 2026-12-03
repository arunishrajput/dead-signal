import type { Page } from '@playwright/test';
import { expect, flowState, newGame, openGame, simulateOnlyOnCI, test } from './fixtures.ts';

// Night 5 at the relay station (P17.4–P17.5, GDD §4 "Aadhi Raat"): the Negis' quarter (the scene
// of coming home; his father's station keys, the diesel, Mohan's last letter = tale 20; the height
// marks read where they are = tale 24; her birthday tape); the wicket opened by the keys; the
// starting handle, the fuel; three cranks each just after a cough catch the generator and the
// station's lamps come up; the engineer's tape (tale 21) and the station's papers (tales 22 and
// 23); Sharda's King Who Did Not Answer on the studio's dial (tale 25); the mast's ladder, its top,
// and down into the studio (ON AIR); the last broadcast there; the final riddle answered Meri; the
// transmitter's switch; ending A's card. Night 5 by a skip, no creatures; places by the built
// prefabs' markers; scenes skipped once seen. (Every ending from the broadcast's autosave:
// `story-skeleton.spec`; each ending alone: `endings.spec`.)

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;
const LOAD_MS = CI ? 240_000 : 180_000;
const STATION = 'poi:relay-station';
const QUARTERS = 'poi:staff-quarters';

type V3 = [number, number, number];
type Hook = {
  teleport(at: string | V3, o?: { yawDeg?: number }): void;
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  buildings: { poi(id: string): { markers: Record<string, V3> } | null };
  interiors: { stats(): { poi: string; lit: number }[] };
  interaction: { use(id: string): boolean; focus(): string | null };
  inventory: { get(): { pouch: string[]; tales: string[] } };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  broadcast: { finish(): void };
  sequence: { skip(): void };
  doors: { state(id: string): string };
};
type State = {
  chapter?: { started: string };
  sequence?: { running: string | null };
  narrative?: { flags: Record<string, unknown>; objectives: Record<string, string> };
  overlay?: { open: string | null; subject: string | null };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
  generator?: { on: boolean; hits: number; sinceCoughS: number; answered: boolean };
  interiors?: { room: string | null };
};
const state = (page: Page): Promise<State> =>
  page.evaluate(() => (window.__DS__ as unknown as { state(): State }).state());
const ds = (page: Page, fn: (h: Hook, ...a: unknown[]) => unknown, ...args: unknown[]) =>
  page.evaluate(
    ([src, a]) => new Function('h', 'a', `return (${src})(h, ...a)`)(window.__DS__, a),
    [fn.toString(), args] as const,
  );
const flag = async (page: Page, key: string) => (await state(page)).narrative?.flags[key];
const until = (page: Page, key: string, timeout = STATE_MS) =>
  expect.poll(() => flag(page, key), { timeout }).toBeTruthy();
const use = (page: Page, id: string) =>
  expect
    .poll(() => ds(page, (h, i) => h.interaction.use(i as string), id), { timeout: STATE_MS })
    .toBe(true);
const inv = async (page: Page) =>
  (await ds(page, (h) => h.inventory.get())) as { pouch: string[]; tales: string[] };
const lit = async (page: Page) =>
  ((await ds(page, (h) => h.interiors.stats())) as { poi: string; lit: number }[]).find(
    (s) => s.poi === STATION,
  )?.lit ?? 0;

async function start(page: Page): Promise<void> {
  await newGame(page);
  const begin = page.getByRole('button', { name: /Click to begin/ });
  await begin.waitFor({ timeout: LOAD_MS });
  await begin.click({ timeout: STATE_MS });
  await expect.poll(() => flowState(page), { timeout: STATE_MS }).toBe('playing');
}
/** Stands at a built POI's prefab marker (world feet), once the POI is built. */
async function standAt(page: Page, poi: string, marker: string, yawDeg = 0): Promise<void> {
  await expect
    .poll(
      () =>
        ds(page, (h, p, m) => !!h.buildings.poi(p as string)?.markers[m as string], poi, marker),
      { timeout: STATE_MS },
    )
    .toBe(true);
  await ds(
    page,
    (h, p, m, y) => {
      const at = h.buildings.poi(p as string)?.markers[m as string];
      if (!at) throw new Error(`no marker ${String(m)}`);
      h.teleport([at[0], at[1] + 0.05, at[2]], { yawDeg: y as number });
    },
    poi,
    marker,
    yawDeg,
  );
}
async function read(page: Page, id: string, doc: string): Promise<void> {
  await use(page, id);
  await expect
    .poll(async () => (await state(page)).overlay?.subject, { timeout: STATE_MS })
    .toBe(doc);
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await state(page)).overlay?.open ?? null, { timeout: STATE_MS })
    .toBeNull();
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

test('Night 5: home, the generator, the mast, the studio, the last riddle, ending A', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 1_800_000 : 600_000);
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await start(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => h.skipTo('n5', 'dusk'));
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n5');

  // Home: the quarter he grew up in.
  await ds(page, (h) => {
    h.setTime('19:30');
    h.teleport('staff-quarters', { yawDeg: 180 });
  });
  await standAt(page, QUARTERS, 'negi-home', 180);
  await sawSequence(page, 'sequence:n5.home');
  await until(page, 'flag:n5.home');
  await use(page, `${QUARTERS}/item:gate-key`);
  await use(page, `${QUARTERS}/item:diesel`);
  await expect
    .poll(async () => (await inv(page)).pouch, { timeout: STATE_MS })
    .toEqual(expect.arrayContaining(['item:key-relay-gate', 'item:diesel']));
  await read(page, `${QUARTERS}/item:mohan-letter`, 'doc:mohan-letter');
  // The height marks, read where they are (the lullaby's rule beside them).
  await use(page, `${QUARTERS}/interactable:height-marks`);
  await expect
    .poll(async () => (await state(page)).overlay?.subject, { timeout: STATE_MS })
    .toBe('doc:height-marks');
  await page.keyboard.press('Escape');
  await until(page, 'flag:n5.marks');
  await expect.poll(async () => (await state(page)).sequence?.running ?? null).toBeNull();
  await use(page, `${QUARTERS}/interactable:birthday-tape`);
  await sawSequence(page, 'sequence:n5.birthday-tape');
  await until(page, 'flag:n5.birthday-tape');
  expect((await inv(page)).tales).toEqual(expect.arrayContaining(['tale:20', 'tale:24']));

  // The station: the wicket opened by his father's keys; the handle, the fuel.
  await ds(page, (h) => h.teleport('relay-station', { yawDeg: 0 }));
  await standAt(page, STATION, 'wicket', 0);
  expect(await ds(page, (h) => h.doors.state('poi:relay-station/door:wicket'))).toBe('locked');
  await use(page, 'poi:relay-station/door:wicket');
  await until(page, 'flag:n5.inside');
  await use(page, `${STATION}/item:crank`);
  await standAt(page, STATION, 'fuel-tank', 0);
  await use(page, `${STATION}/interactable:fuel-tank`);
  await sawSequence(page, 'sequence:n5.fuel');
  await until(page, 'flag:n5.fuel');

  // The generator: the first crank sets it turning; three cranks, each just after a cough.
  expect(await lit(page)).toBe(0);
  await standAt(page, STATION, 'generator', 0);
  await use(page, `${STATION}/interactable:generator`);
  await expect.poll(async () => (await state(page)).generator?.on).toBe(true);
  const caught = await page.evaluate(async () => {
    const d = window.__DS__ as unknown as Hook & { state(): State };
    const t0 = performance.now();
    while (
      performance.now() - t0 < 40_000 &&
      d.state().narrative?.flags['flag:n5.power'] !== true
    ) {
      const g = d.state().generator;
      if (g?.on && !g.answered && g.sinceCoughS > 0.05 && g.sinceCoughS < 0.35) {
        d.interaction.use('poi:relay-station/interactable:generator');
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    return d.state().narrative?.flags['flag:n5.power'] === true;
  });
  expect(caught).toBe(true);
  await sawSequence(page, 'sequence:n5.generator');
  // The station's lamps come up (all but ON AIR).
  await expect.poll(() => lit(page), { timeout: STATE_MS }).toBe(9);

  // The engineer's tape (tale 21); the night's log, the announcer's resignation (tale 22), the
  // 1986 envelope on the studio table (tale 23).
  await use(page, `${STATION}/interactable:engineer-tape`);
  await sawSequence(page, 'sequence:any.engineer-tape');
  await read(page, `${STATION}/item:transmitter-log`, 'doc:transmitter-log');
  await read(page, `${STATION}/item:announcer-letter`, 'doc:announcer-letter');
  await read(page, `${STATION}/item:envelope-1986`, 'doc:envelope-1986');
  expect((await inv(page)).tales).toEqual(
    expect.arrayContaining(['tale:21', 'tale:22', 'tale:23']),
  );

  // The mast: its ladder (open with the power), up to the top; its scene sends him to the
  // studio, where ON AIR comes on.
  await standAt(page, STATION, 'ladder-foot', 180);
  await use(page, 'mast:ladder');
  await sawSequence(page, 'sequence:n5.climb');
  await ds(page, (h) => h.input.hold('moveForward'));
  await until(page, 'flag:n5.climbed', CI ? 600_000 : 120_000);
  await ds(page, (h) => h.input.releaseAll());
  await sawSequence(page, 'sequence:n5.mast-top');
  await until(page, 'flag:n5.studio');
  await expect
    .poll(async () => (await state(page)).interiors?.room, { timeout: STATE_MS })
    .toBe('poi:relay-station/room:studio-0');
  await expect.poll(() => lit(page), { timeout: STATE_MS }).toBe(10);

  // Her King Who Did Not Answer, on the studio's dial (tale 25).
  await ds(page, (h) => {
    h.radioItem.power(true);
    h.radioItem.raise(true);
    h.radioItem.tune(1386);
  });
  await expect
    .poll(async () => (await inv(page)).tales, { timeout: STATE_MS })
    .toContain('tale:25');

  // Midnight in the studio, ears covered: the last broadcast; Meri (666 kHz).
  await ds(page, (h) => {
    h.radioItem.raise(false);
    h.input.hold('coverEars');
    h.setTime('23:54');
  });
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(5);
  await ds(page, (h) => {
    h.broadcast.finish();
    h.input.releaseAll();
  });
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h) => {
    h.radioItem.raise(true);
    h.radioItem.tune(666);
  });
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await expect.poll(() => flag(page, 'flag:n5.final-answer'), { timeout: STATE_MS }).toBe('meri');
  await ds(page, (h) => h.input.releaseAll());

  // Ending A: the tower reads his name until he pulls the transmitter's switch.
  await expect
    .poll(async () => (await state(page)).narrative?.objectives['objective:n5.sabotage'], {
      timeout: STATE_MS,
    })
    .toBe('active');
  await use(page, `${STATION}/interactable:transmitter`);
  await until(page, 'flag:ending.a-sabotaged');
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 })
    .toBe('epilogue');
  const card = page.getByTestId('ending-card');
  await expect(card).toBeVisible({ timeout: STATE_MS * 2 });
  await expect(card).toHaveAttribute('data-ending', 'a');
  expect(consoleErrors).toEqual([]);
});
