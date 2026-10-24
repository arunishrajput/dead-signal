import { test as base } from '@playwright/test';

export type RendererOption = 'webgl' | 'webgpu';

export type TestOptions = {
  /** Backend the project runs the game with (`?renderer=`); set per project in playwright.config.ts. */
  readonly renderer: RendererOption;
};

export const test = base.extend<TestOptions>({
  renderer: ['webgl', { option: true }],
});

export { expect } from '@playwright/test';
