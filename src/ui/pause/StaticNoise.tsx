import type { ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import styles from './PauseMenu.module.css';

/** The static's size in cells (scaled up, unsmoothed) and how often it changes. */
const W = 192;
const H = 108;
const FRAME_MS = 50;

/**
 * Radio static over the frozen frame (GDD §11: the pause fills the screen with static): a small
 * canvas of grey noise, redrawn at 20 Hz and stretched over the screen; still with Reduce Motion
 * and while the tab is hidden. ~0.1 ms a redraw.
 */
export function StaticNoise({ still }: { readonly still: boolean }): ReactElement {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const image = context.createImageData(W, H);
    const px = image.data;
    let seed = 0x9e3779b9;
    const draw = (): void => {
      for (let i = 0; i < px.length; i += 4) {
        // xorshift32: cheap, and no allocation per frame.
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const v = (seed >>> 24) & 0xff;
        px[i] = v;
        px[i + 1] = v;
        px[i + 2] = v;
        px[i + 3] = 255;
      }
      context.putImageData(image, 0, 0);
    };
    draw();
    if (still) return;
    let last = 0;
    let frame = 0;
    const tick = (now: number): void => {
      frame = requestAnimationFrame(tick);
      if (document.hidden || now - last < FRAME_MS) return;
      last = now;
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [still]);
  return <canvas ref={canvas} className={styles.static} width={W} height={H} />;
}
