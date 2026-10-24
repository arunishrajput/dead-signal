import { defineConfig, devices } from '@playwright/test';
import type { TestOptions } from './tests/e2e/fixtures.ts';

const PORT = 4173;
const isCI = !!process.env.CI;

export default defineConfig<TestOptions>({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // E2E runs against the production build, not the dev server.
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
  projects: [
    {
      // CI-safe: WebGL2 through ANGLE (SwiftShader on GPU-less CI runners).
      name: 'webgl',
      use: { ...devices['Desktop Chrome'], renderer: 'webgl' },
    },
    {
      // Local only. New-headless Chromium (channel 'chromium') exposes the Mac's Metal adapter;
      // the default headless shell does not. The spec skips itself without an adapter and on CI.
      name: 'webgpu',
      use: { ...devices['Desktop Chrome'], channel: 'chromium', renderer: 'webgpu' },
    },
  ],
});
