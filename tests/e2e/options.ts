// DOM-free on purpose: playwright.config.ts imports it, and configs typecheck without the DOM lib.

export type RendererOption = 'webgl' | 'webgpu';

export type TestOptions = {
  /** Backend the project runs the game with (`?renderer=`); set per project in playwright.config.ts. */
  readonly renderer: RendererOption;
};
