import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';
import type { TestOptions } from './tests/e2e/options.ts';

/**
 * The perf route (tests/e2e/perf-route.spec.ts, `pnpm test:perf`) and the POI sweep
 * (tests/e2e/perf-pois.spec.ts, `pnpm perf:pois`, P18.1) and the memory soak (tests/e2e/soak.spec.ts,
 * `pnpm test:soak`, P18.2) and the frame-delivery control (tests/e2e/frame-control.spec.ts,
 * `pnpm perf:control`, P18.8): one test at a time, so nothing
 * else competes for the GPU, at the PRD's reference 1920×1080. Local only (Dev hardware). Both
 * projects run new-headless Chromium (channel 'chromium'): the default headless shell draws WebGL
 * with SwiftShader on macOS, not the GPU.
 */
const VIEWPORT = { width: 1920, height: 1080 };

export default defineConfig<TestOptions>({
  ...base,
  testIgnore: [],
  testMatch: ['perf-route.spec.ts', 'perf-pois.spec.ts', 'soak.spec.ts', 'frame-control.spec.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  projects: base.projects?.map((project) => ({
    ...project,
    use: {
      ...project.use,
      channel: 'chromium',
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      // Tracing records a screencast all along, which stalled about one frame in four runs by
      // ~95 ms outside the page (P4.9: 3 of 11 runs with it, 0 of 4 without).
      trace: 'off',
      // `PERF_UNCAPPED=1` (P8.7): frames as fast as the GPU allows, so the times show the real
      // cost and headroom (under vsync every frame reads the refresh interval).
      ...(process.env.PERF_UNCAPPED
        ? { launchOptions: { args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] } }
        : {}),
      screenshot: 'off',
    },
  })),
});
