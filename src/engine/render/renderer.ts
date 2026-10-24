import type { Renderer } from 'three/webgpu';
import { WebGPURenderer } from 'three/webgpu';
import type { Backend } from './backend';

export type DeviceLoss = {
  readonly api: 'WebGPU' | 'WebGL';
  readonly message: string;
  readonly reason: string | null;
};

export type RendererOptions = {
  readonly backend: Backend;
  /**
   * Canvas MSAA. Leave it off: the post pipeline draws one full-screen quad to the canvas, and
   * anti-aliasing is a per-tier post effect.
   */
  readonly antialias: boolean;
  /** Called after three has marked the renderer lost (it stops rendering on its own). */
  readonly onDeviceLost?: (loss: DeviceLoss) => void;
};

/**
 * Creates and initializes the renderer (ARCHITECTURE §5.2). Requesting WebGPU still yields WebGL2
 * when the adapter request fails inside `init()`, so callers must read {@link activeBackend}.
 */
export async function createRenderer(
  canvas: HTMLCanvasElement,
  options: RendererOptions,
): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({
    canvas,
    antialias: options.antialias,
    forceWebGL: options.backend === 'webgl',
    powerPreference: 'high-performance',
  });
  const markLost = renderer.onDeviceLost;
  renderer.onDeviceLost = (info) => {
    // three's default handler logs the loss and stops all further rendering on this renderer.
    markLost.call(renderer, info);
    options.onDeviceLost?.({ api: info.api, message: info.message, reason: info.reason });
  };
  await renderer.init();
  return renderer;
}

/** The backend the renderer actually runs on. */
export function activeBackend(renderer: Renderer): Backend {
  return 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl';
}
