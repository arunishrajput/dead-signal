import type { Page } from '@playwright/test';
import { expect, expectPlayer, openGame, startGame, test } from './fixtures.ts';

// A lost GPU device (P18.6, PRD §6.3): the renderer is recreated and the scene rebuilt from what
// the player had at the moment of the loss (an in-memory snapshot of every save slice), not from
// the session's source save (a new game here: the barricade road, no flags).

type Hook = { narrative: { setFlag(key: string, value?: boolean): void } };

const FLAG = 'flag:n1.fuse-seen';

const flagged = (page: Page) =>
  page.evaluate(
    (key) =>
      (window.__DS__?.state() as { narrative?: { flags: Record<string, unknown> } } | undefined)
        ?.narrative?.flags[key] ?? null,
    FLAG,
  );

test('a lost device rebuilds the scene where the player was, flags kept', async ({
  page,
  renderer,
  consoleErrors,
}) => {
  test.skip(renderer !== 'webgl', 'WEBGL_lose_context exists on WebGL only');
  // Two world loads (the start, the rebuild).
  test.setTimeout(5 * 60_000);
  await openGame(page, renderer, 'time=21:00&nocreatures');
  await startGame(page);
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);
  // Somewhere the session's start isn't, with a flag it doesn't have.
  const bazaar = await page.evaluate(() => window.__DS__?.level.markers.bazaar ?? null);
  expect(bazaar).not.toBeNull();
  if (!bazaar) return;
  await page.evaluate(
    ([at, key]) => {
      window.__DS__?.teleport([at[0], at[1] + 0.05, at[2]]);
      (window.__DS__ as unknown as Hook).narrative.setFlag(key, true);
    },
    [bazaar, FLAG] as const,
  );
  await expectPlayer(page, (p) => p.grounded && !p.held, 30_000);
  expect(await flagged(page)).toBe(true);

  const lost = await page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_lose_context');
    ext?.loseContext();
    return ext !== undefined && ext !== null;
  });
  expect(lost).toBe(true);

  // A new canvas and scene. Its pointer lock went with the old canvas, so the game pauses (a
  // player clicks Resume); then he stands at the bazaar again, the flag still set.
  await expect
    .poll(() => page.evaluate(() => window.__DS__?.state().flow), { timeout: 120_000 })
    .toBe('paused');
  await page.evaluate(() =>
    (window.__DS__ as unknown as { flowSend(action: string): void }).flowSend('resume'),
  );
  await expectPlayer(
    page,
    (p) => p.grounded && !p.held && Math.hypot(p.feet[0] - bazaar[0], p.feet[2] - bazaar[2]) < 3,
    120_000,
  );
  expect(await flagged(page)).toBe(true);
  // The loss itself is reported as a warning, not an error.
  expect(consoleErrors.filter((e) => !/context lost|device lost/i.test(e))).toEqual([]);
});
