import type { Scheduler } from '@engine/core/scheduler';

/** A save's thumbnail (ARCHITECTURE §17): the frame, cropped to fill, as a small JPEG data URL. */

export type ThumbnailSize = {
  readonly width: number;
  readonly height: number;
  /** JPEG quality, 0–1. */
  readonly quality: number;
};

/** The source rectangle that fills `dstW × dstH` without stretching (centre crop). Pure. */
export function coverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
}

/**
 * Draws `source` (the game canvas) into a thumbnail. Call it in the same task as the frame was
 * drawn: a WebGL canvas without `preserveDrawingBuffer` (and a WebGPU canvas) reads back empty
 * once the browser has presented it. Undefined where a 2D canvas or JPEG encoding is unavailable.
 */
export function captureThumbnail(
  source: HTMLCanvasElement,
  size: ThumbnailSize,
): string | undefined {
  if (source.width === 0 || source.height === 0) return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    const { sx, sy, sw, sh } = coverCrop(source.width, source.height, size.width, size.height);
    context.drawImage(source, sx, sy, sw, sh, 0, 0, size.width, size.height);
    const url = canvas.toDataURL('image/jpeg', size.quality);
    return url.startsWith('data:image/') ? url : undefined;
  } catch {
    return undefined;
  }
}

let captures = 0;

/**
 * The next frame the scheduler draws, as a thumbnail: a one-shot render-phase system after the
 * post pipeline's (order 0), so it reads the canvas in the task that drew it. Resolves undefined
 * when no frame is drawn within `timeoutMs` (a hidden tab) or the capture fails.
 */
export function captureNextFrame(
  scheduler: Scheduler,
  canvas: () => HTMLCanvasElement | null,
  size: ThumbnailSize,
  timeoutMs = 1500,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (url: string | undefined): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unregister();
      resolve(url);
    };
    const unregister = scheduler.register({
      id: `save.thumbnail.${++captures}`,
      phase: 'render',
      order: 1000,
      enabled: true,
      update: () => {
        const source = canvas();
        finish(source ? captureThumbnail(source, size) : undefined);
      },
    });
    const timer = setTimeout(() => finish(undefined), timeoutMs);
  });
}
