import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, simulateOnlyOnCI, startGame, test } from './fixtures.ts';

// The interaction system (P11.1) at Bhola Dhaba: facing the back room's shut door it takes focus
// through the centre ray (its leaf's collider), the prompt shows its verb, `interact` opens it and
// the verb turns to Close; at the PCO booth the phone (a point, no collider of its own) takes
// focus through the 15° cone with a clear line of sight and is used; turned
// away, nothing has focus and the prompt is gone. State and DOM only (no pixel reads), so it runs
// on CI's software GL too.

const CI = !!process.env.CI;
/** Teleports and colliders take a while on software GL (the world draws at < 1 FPS). */
const STATE_MS = CI ? 90_000 : 20_000;
const DOOR = 'poi:dhaba/door:back-room';
const PHONE = 'poi:dhaba/interactable:phone';

type Info = { kind: string; verb: string; available: boolean; point: [number, number, number] };
type InteractionHook = { focus(): string | null; info(id: string): Info | null; ids(): string[] };
type InteractionState = { focus: string | null; uses: number; log: string[]; hintParts: number };
type Hook = {
  interaction?: InteractionHook;
  doors?: {
    list(): { id: string; center: [number, number, number]; outward: [number, number, number] }[];
    state(id: string): string | null;
  };
  buildings?: {
    castDown(x: number, z: number, fromY?: number): { y: number } | null;
    poi(id: string): { markers: Record<string, [number, number, number]> } | null;
  };
};

const focus = (page: Page): Promise<string | null> =>
  page.evaluate(() => (window.__DS__ as unknown as Hook).interaction?.focus() ?? null);

const interaction = (page: Page): Promise<InteractionState | undefined> =>
  page.evaluate(
    () =>
      (window.__DS__?.state() as unknown as { interaction?: InteractionState } | undefined)
        ?.interaction,
  );

const promptVerb = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector('[data-testid="prompt-verb"]')?.textContent ?? null);

/** Stands at `feet` looking at `target` from the eye (yaw 0 faces −z; pitch up is positive). */
async function lookFrom(
  page: Page,
  feet: readonly [number, number, number],
  target: readonly [number, number, number],
): Promise<void> {
  await page.evaluate(
    ([f, t]) => {
      // The standing eye (GDD §7.1).
      const dx = t[0] - f[0];
      const dy = t[1] - (f[1] + 1.62);
      const dz = t[2] - f[2];
      const yawDeg = (Math.atan2(-dx, -dz) * 180) / Math.PI;
      const pitchDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
      window.__DS__?.teleport([f[0], f[1] + 0.02, f[2]], { yawDeg, pitchDeg });
    },
    [feet, target] as const,
  );
}

test('focus → prompt → interact: a door by the centre ray, the phone by the cone', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.slow(true, 'the world compiles cold in each fresh worker (~20 s); CI draws in software');
  await openGame(page, renderer, 'level=world&spawn=dhaba');
  await startGame(page);
  await simulateOnlyOnCI(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, STATE_MS);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window.__DS__?.state() as { doors?: { bodies: number } } | undefined)?.doors?.bodies,
        ),
      { timeout: STATE_MS },
    )
    .toBe(2);
  const ids = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).interaction?.ids() ?? [],
  );
  expect(ids).toEqual(expect.arrayContaining([DOOR, 'poi:dhaba/door:pco', PHONE]));

  // The back room starts locked (P11.10, `keys.spec`): unlocked here.
  await page.evaluate(
    (id) =>
      (window.__DS__ as unknown as { doors?: { lock(id: string, on: boolean): void } }).doors?.lock(
        id,
        false,
      ),
    DOOR,
  );
  // Before the shut door, facing it: focus, the hint on its leaf, the prompt's verb.
  const door = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).doors?.list().find((d) => d.id === id) ?? null,
    DOOR,
  );
  if (!door) throw new Error(`no door ${DOOR}`);
  const [cx, cy, cz] = door.center;
  const [ox, , oz] = door.outward;
  const floor = await page.evaluate(
    ([x, z, y]) => (window.__DS__ as unknown as Hook).buildings?.castDown(x, z, y)?.y ?? null,
    [cx + ox * 1.4, cz + oz * 1.4, cy + 1.5] as const,
  );
  await lookFrom(page, [cx + ox * 1.4, floor ?? cy, cz + oz * 1.4], [cx, cy + 1.5, cz]);
  await expect.poll(() => focus(page), { timeout: STATE_MS }).toBe(DOOR);
  await expect.poll(() => promptVerb(page), { timeout: STATE_MS }).toBe('Open');
  expect((await interaction(page))?.hintParts).toBe(1);

  // `interact` opens it; looking through the doorway the verb is Close.
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect
    .poll(() => page.evaluate((id) => (window.__DS__ as unknown as Hook).doors?.state(id), DOOR), {
      timeout: STATE_MS,
    })
    .toBe('open');
  await expect.poll(() => promptVerb(page), { timeout: STATE_MS }).toBe('Close');

  // At the PCO booth, looking at the phone: the cone picks it (no collider of its own).
  const phone = await page.evaluate(
    (id) => (window.__DS__ as unknown as Hook).interaction?.info(id) ?? null,
    PHONE,
  );
  const pco = await page.evaluate(
    () => (window.__DS__ as unknown as Hook).buildings?.poi('poi:dhaba')?.markers.pco ?? null,
  );
  if (!phone || !pco) throw new Error('no phone or PCO marker');
  expect(phone).toMatchObject({ kind: 'use', verb: 'lift', available: true });
  await lookFrom(page, pco, phone.point);
  await expect.poll(() => focus(page), { timeout: STATE_MS }).toBe(PHONE);
  await expect.poll(() => promptVerb(page), { timeout: STATE_MS }).toBe('Lift');
  // No mesh of its own (the props are merged): no hint.
  expect((await interaction(page))?.hintParts).toBe(0);
  await page.evaluate(() => window.__DS__?.input.press('interact'));
  await expect
    .poll(async () => (await interaction(page))?.log ?? [], { timeout: STATE_MS })
    .toEqual([`open ${DOOR}`, `lift ${PHONE}`]);

  // Turned away: nothing has focus, the prompt is gone.
  await lookFrom(page, pco, [pco[0] + 5, pco[1] + 1.62, pco[2] + 5]);
  await expect.poll(() => focus(page), { timeout: STATE_MS }).toBe(null);
  await expect(page.getByTestId('prompt')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
});
