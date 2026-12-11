import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';
import type { TestOptions } from './tests/e2e/options.ts';

/**
 * Deployed QA (P19.5): specs against a running site, the release build as players get it, with
 * the host's headers, its Content-Security-Policy and the offline worker:
 * `DEPLOYED_URL=https://dead-signal-5ra.pages.dev pnpm test:deployed` (or `pnpm site:dev`'s
 * http://localhost:8788 for a dry run). No local server is started. A release build has `__DS__`
 * only with `?debug`, which `openGame` adds whenever DEPLOYED_URL is set.
 */
const url = process.env.DEPLOYED_URL;
if (!url) throw new Error('Set DEPLOYED_URL, e.g. DEPLOYED_URL=https://dead-signal-5ra.pages.dev');

export default defineConfig<TestOptions>({
  ...base,
  testIgnore: [],
  testMatch: [
    'smoke.spec.ts',
    'boot.spec.ts',
    'title.spec.ts',
    'offline.spec.ts',
    'story-skeleton.spec.ts',
  ],
  retries: 0,
  webServer: undefined,
  use: { ...base.use, baseURL: url },
});
