import { expect, test } from './fixtures.ts';

test('boots, renders a canvas on the requested backend, and logs no errors', async ({
  page,
  renderer,
}) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  test.skip(
    renderer === 'webgpu' && !!process.env.CI,
    'WebGPU E2E runs locally only (no GPU adapter on CI runners)',
  );

  await page.goto(`/?renderer=${renderer}`);

  if (renderer === 'webgpu') {
    // Probe on the app's origin: about:blank isn't a secure context, so navigator.gpu is absent there.
    const hasAdapter = await page.evaluate(
      async () => (await navigator.gpu?.requestAdapter()) != null,
    );
    test.skip(!hasAdapter, 'no WebGPU adapter in this browser');
  }

  // Placeholder for `__DS__.ready` (Phase 1).
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await expect(page.locator('canvas')).toBeVisible();
  expect(await page.evaluate(() => document.body.dataset.backend)).toBe(renderer);
  expect(errors).toEqual([]);
});
