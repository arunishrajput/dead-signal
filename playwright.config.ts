import { defineConfig, devices } from '@playwright/test';
import type { TestOptions } from './tests/e2e/options.ts';

const PORT = 4173;
const isCI = !!process.env.CI;

export default defineConfig<TestOptions>({
  testDir: 'tests/e2e',
  // The perf route, the POI sweep, the memory soak and the frame control run alone on an idle
  // machine: `pnpm test:perf`, `pnpm perf:pois`, `pnpm test:soak`, `pnpm perf:control`
  // (playwright.perf.config.ts).
  testIgnore: ['perf-route.spec.ts', 'perf-pois.spec.ts', 'soak.spec.ts', 'frame-control.spec.ts'],
  outputDir: 'test-results',
  fullyParallel: true,
  // Locally every spec draws on the one GPU: more workers make the open world's cold shader
  // compiles contend (P7.7: 7 workers pushed three WebGL loads past the 60 s budget; P11's close:
  // 4 workers pushed five past it, all green with 2; the world grows every phase). CI keeps
  // Playwright's default for its runner.
  workers: isCI ? undefined : 2,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // CI draws with SwiftShader (no GPU): loading and every UI wait take several times longer.
  timeout: isCI ? 60_000 : 30_000,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // The build registers an offline cache (P19.4); specs run without it, so each starts clean
    // and sees the network. offline.spec.ts allows it.
    serviceWorkers: 'block',
  },
  // E2E runs against an optimized build in `test` mode (window.__DS__ on, debug overlays off),
  // written to its own folder so it never overwrites the production `dist/`.
  webServer: {
    command: `pnpm exec vite build --mode test --outDir dist-test && pnpm exec vite preview --outDir dist-test --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
  projects: [
    {
      // WebGL2 through ANGLE. On CI: the default headless shell (SwiftShader, no GPU). Locally:
      // new-headless Chromium, which draws on the Mac's GPU; the headless shell would draw with
      // SwiftShader there too, and the open world's forest (P5.3) is too slow in software.
      name: 'webgl',
      use: {
        ...devices['Desktop Chrome'],
        ...(isCI ? {} : { channel: 'chromium' }),
        renderer: 'webgl',
      },
    },
    {
      // Local only. New-headless Chromium (channel 'chromium') exposes the Mac's Metal adapter;
      // the default headless shell does not. The spec skips itself without an adapter and on CI.
      name: 'webgpu',
      use: { ...devices['Desktop Chrome'], channel: 'chromium', renderer: 'webgpu' },
    },
  ],
});
