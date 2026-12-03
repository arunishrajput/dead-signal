import type { Page } from '@playwright/test';
import { expect, flowState, newGame, openGame, simulateOnlyOnCI, test } from './fixtures.ts';

// Night 4 at Kaal Ghat (P17.2–P17.3, GDD §4 "Kaal Ghat"): over the iron bridge (the boatman's
// letter on its rail, tale 18); on the terrace after dark the pack's scene; the keeper's register
// on the hut's shelf; the mashaal from the wood shed, lit at the pyre that never went out; under
// the bargad the Vetala's reveal, then the memory of 1986 (a child's height on the bazaar's street,
// the Vetala's figure gone), back under the bargad after it; the register loop's gap; the
// broadcast at the ghat; Riddle 4 (Raaz, 1323 kHz); dawn into Night 5. Night 4 by a skip, no
// creatures; places by the built prefabs' markers (`buildings.poi`); scenes skipped once seen.

const CI = !!process.env.CI;
const STATE_MS = CI ? 180_000 : 45_000;
const LOAD_MS = CI ? 240_000 : 180_000;
const GHAT = 'poi:kaal-ghat';
const BRIDGE = 'poi:iron-bridge';

type V3 = [number, number, number];
type Hook = {
  teleport(at: string | V3, o?: { yawDeg?: number }): void;
  skipTo(id: string, beat?: string): void;
  setTime(hhmm: string): void;
  buildings: { poi(id: string): { markers: Record<string, V3> } | null };
  interaction: { use(id: string): boolean; focus(): string | null };
  inventory: { get(): { pouch: string[]; letters: string[]; tales: string[] } };
  radioItem: { tune(khz: number): void; power(on: boolean): void; raise(on: boolean): void };
  input: { hold(action: string): void; releaseAll(): void };
  broadcast: { finish(): void };
  sequence: { skip(): void };
};
type State = {
  chapter?: { started: string };
  sequence?: { running: string | null };
  narrative?: { flags: Record<string, unknown> };
  overlay?: { open: string | null; subject: string | null };
  broadcast?: { night: number | null };
  riddle?: { phase: string } | null;
  figures?: { shown: string[] };
  player?: { feet: V3 };
  creatures?: { player: { eyeM: number } };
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
const pouch = async (page: Page) =>
  ((await ds(page, (h) => h.inventory.get())) as { pouch: string[] }).pouch;
const tales = async (page: Page) =>
  ((await ds(page, (h) => h.inventory.get())) as { tales: string[] }).tales;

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
      {
        timeout: STATE_MS,
      },
    )
    .toBe(true);
  await ds(
    page,
    (h, p, m, y) => {
      const at = h.buildings.poi(p as string)?.markers[m as string];
      if (!at) throw new Error(`no marker ${String(m)}`);
      const [x, fy, z] = at;
      h.teleport([x, fy + 0.05, z], { yawDeg: y as number });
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

test('Night 4: the bridge, the pack, the mashaal, the Vetala, the memory, Riddle 4', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.setTimeout(CI ? 1_500_000 : 480_000);
  await openGame(page, renderer, 'nocreatures&time=18:30');
  await start(page);
  await simulateOnlyOnCI(page);
  await ds(page, (h) => h.skipTo('n4', 'dusk'));
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS })
    .toBe('n4');

  // The iron bridge: mid-span, the boatman's letter tied to the rail (tale 18).
  await ds(page, (h) => h.teleport('iron-bridge', { yawDeg: 90 }));
  await standAt(page, BRIDGE, 'middle', 90);
  await until(page, 'flag:n4.bridge');
  await read(page, `${BRIDGE}/item:boatman-letter`, 'doc:boatman-letter');
  expect(await tales(page)).toContain('tale:18');

  // Kaal Ghat after dark: on the terrace, the pack's scene.
  await ds(page, (h) => {
    h.setTime('21:00');
    h.teleport('kaal-ghat', { yawDeg: 180 });
  });
  await until(page, 'flag:n4.arrived');
  await standAt(page, GHAT, 'terrace', 90);
  await sawSequence(page, 'sequence:n4.pack');
  await until(page, 'flag:n4.pack-met');

  // The keeper's register; the mashaal, lit at the pyre that never went out.
  await read(page, `${GHAT}/item:pyre-register`, 'doc:pyre-register');
  await use(page, `${GHAT}/item:mashaal`);
  await expect.poll(() => pouch(page), { timeout: STATE_MS }).toContain('item:mashaal');
  await standAt(page, GHAT, 'pyre-1', 0);
  await use(page, `${GHAT}/interactable:pyre`);
  await until(page, 'flag:n4.mashaal-lit');

  // Under the bargad: the reveal shows the Vetala; then the memory of 1986.
  await standAt(page, GHAT, 'bargad', -70);
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe('sequence:n4.reveal');
  await expect
    .poll(async () => (await state(page)).figures?.shown ?? [], { timeout: STATE_MS })
    .toContain('vetala-hang');
  await sawSequence(page, 'sequence:n4.reveal');
  await until(page, 'flag:n4.vetala-seen');
  await expect
    .poll(async () => (await state(page)).sequence?.running, { timeout: STATE_MS })
    .toBe('sequence:n4.memory');
  // Nine again, on the bazaar's street (its chowk near the world's origin), the Vetala gone.
  await expect
    .poll(async () => (await state(page)).creatures?.player.eyeM ?? 9, { timeout: STATE_MS })
    .toBeLessThan(1.2);
  await expect
    .poll(
      async () => {
        const [x, , z] = (await state(page)).player?.feet ?? [999, 0, 999];
        return Math.hypot(x, z);
      },
      { timeout: STATE_MS },
    )
    .toBeLessThan(40);
  expect((await state(page)).figures?.shown ?? []).not.toContain('vetala-hang');
  await sawSequence(page, 'sequence:n4.memory');
  await until(page, 'flag:n4.memory-done');
  // Back under the bargad, his own height.
  const bargad = (await ds(
    page,
    (h, p) => h.buildings.poi(p as string)?.markers.bargad,
    GHAT,
  )) as V3;
  const feet = (await state(page)).player?.feet ?? [0, 0, 0];
  expect(Math.hypot(feet[0] - bargad[0], feet[2] - bargad[2])).toBeLessThan(6);
  await expect
    .poll(async () => (await state(page)).creatures?.player.eyeM ?? 0, { timeout: STATE_MS })
    .toBeGreaterThan(1.5);

  // The register loop again (antenna only: held up), after the memory: the gap where his name
  // was.
  await ds(page, (h) => {
    h.radioItem.power(true);
    h.radioItem.raise(true);
    h.radioItem.tune(1413);
    h.input.hold('antenna');
  });
  await sawSequence(page, 'sequence:n4.gap');
  await until(page, 'flag:n4.gap-heard');

  // The broadcast at the ghat, ears covered; Riddle 4: Raaz (1323 kHz); dawn into Night 5.
  await ds(page, (h) => {
    h.input.releaseAll();
    h.radioItem.raise(false);
    h.input.hold('coverEars');
    h.setTime('23:54');
  });
  await standAt(page, GHAT, 'terrace', 90);
  await expect
    .poll(async () => (await state(page)).broadcast?.night, { timeout: STATE_MS })
    .toBe(4);
  await ds(page, (h) => {
    h.broadcast.finish();
    h.input.releaseAll();
  });
  await expect
    .poll(async () => (await state(page)).riddle?.phase, { timeout: STATE_MS })
    .toBe('open');
  await ds(page, (h) => {
    h.radioItem.raise(true);
    h.radioItem.tune(1323);
  });
  await expect
    .poll(() => ds(page, (h) => h.interaction.focus()), { timeout: STATE_MS })
    .toBe('riddle:speak');
  await ds(page, (h) => h.input.hold('interact'));
  await until(page, 'flag:n4.riddle-right');
  await ds(page, (h) => h.input.releaseAll());
  await expect
    .poll(async () => (await state(page)).chapter?.started, { timeout: STATE_MS * 2 })
    .toBe('n5');
  expect(consoleErrors).toEqual([]);
});
