import type { CSSProperties, ReactElement } from 'react';
import { useEffect, useRef } from 'react';
import { drawFog, drawNight, mastTip, NIGHT } from './night';
import styles from './RainWindow.module.css';
import type { RainSim } from './rain';
import { createRainSim, stepRain } from './rain';
import type { Light } from './rain-draw';
import { drawRain, makeDropSprites } from './rain-draw';

export type RainWindowProps = {
  /** Reduce Motion: one still frame of rain, the mast's light steady. */
  readonly still: boolean;
  /** Wiped into the misted fanlight; null for none. */
  readonly wordmark: string | null;
};

/** The wordmark's face (`ui/menu/menu-fonts.css`): Kalam Bold, a finger's thick stroke. */
const WORDMARK_FAMILY = '"DS Menu Hand", "Kalam", cursive';
/** The same rain each time the title opens. */
const SEED = 1997;
/** Seconds of rain run before a still frame, so drops have gathered and run. */
const SETTLE_S = 4;
/** The rain canvas's resolution cap: drops are soft, more pixels buy nothing. */
const MAX_RAIN_SCALE = 1.5;

const percent = (f: number): string => `${(f * 100).toFixed(3)}%`;

/**
 * The title's glass (P12.5): three stacked canvases, the night beyond it (static), the rain
 * (one canvas animated at a steady low cost: about 250 sprite stamps and two stroked paths a
 * frame; stopped while the tab is hidden, one still frame with Reduce Motion) and the
 * condensation on the inside with the wordmark wiped into it (static). The mast's red light is a
 * DOM dot on the ridge, blinking in CSS.
 */
export function RainWindow({ still, wordmark }: RainWindowProps): ReactElement {
  const box = useRef<HTMLDivElement | null>(null);
  const nightCanvas = useRef<HTMLCanvasElement | null>(null);
  const rainCanvas = useRef<HTMLCanvasElement | null>(null);
  const fogCanvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const el = box.current;
    const nightEl = nightCanvas.current;
    const rainEl = rainCanvas.current;
    const fogEl = fogCanvas.current;
    const night = nightEl?.getContext('2d');
    const rain = rainEl?.getContext('2d');
    const fog = fogEl?.getContext('2d');
    // Without a 2D canvas the window keeps its CSS night (the glass's background).
    if (!el || !nightEl || !rainEl || !fogEl || !night || !rain || !fog) return;

    const sprites = makeDropSprites(document);
    const light: Light = { x: 0, y: 0, r: 1 };
    let sim: RainSim | null = null;
    let width = 0;
    let height = 0;
    let fontReady = false;
    let frame = 0;
    let last = -1;
    let alive = true;

    const paintFog = (): void => {
      drawFog(fog, width, height, fontReady ? wordmark : null, WORDMARK_FAMILY);
    };
    const layout = (): void => {
      width = el.clientWidth;
      height = el.clientHeight;
      if (width < 1 || height < 1) return;
      nightEl.width = width;
      nightEl.height = height;
      fogEl.width = width;
      fogEl.height = height;
      const scale = Math.min(window.devicePixelRatio || 1, MAX_RAIN_SCALE);
      rainEl.width = Math.round(width * scale);
      rainEl.height = Math.round(height * scale);
      rain.setTransform(scale, 0, 0, scale, 0, 0);
      drawNight(night, width, height);
      paintFog();
      light.x = NIGHT.lamp.x * width;
      light.y = NIGHT.lamp.y * height;
      light.r = NIGHT.lamp.glowR * height;
      sim = createRainSim(width, height, SEED);
      if (still) {
        for (let t = 0; t < SETTLE_S; t += 1 / 30) stepRain(sim, 1 / 30);
        drawRain(rain, sim, sprites, light);
      }
    };
    const tick = (now: number): void => {
      frame = requestAnimationFrame(tick);
      if (!sim) return;
      const dt = last < 0 ? 0 : (now - last) / 1000;
      last = now;
      stepRain(sim, dt);
      drawRain(rain, sim, sprites, light);
    };
    const start = (): void => {
      if (still || frame !== 0 || document.visibilityState !== 'visible') return;
      last = -1;
      frame = requestAnimationFrame(tick);
    };
    const stop = (): void => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    // The observer's first call lays out; later ones follow the window's size.
    const observer = new ResizeObserver(layout);
    observer.observe(el);
    document.addEventListener('visibilitychange', onVisibility);
    start();
    // The wordmark waits for its face (a fallback hand would be wiped into the glass for good).
    if (wordmark) {
      const ready = (): void => {
        if (!alive) return;
        fontReady = true;
        if (width > 0) paintFog();
      };
      document.fonts.load(`700 64px ${WORDMARK_FAMILY}`, wordmark).then(ready, ready);
    }
    return () => {
      alive = false;
      stop();
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [still, wordmark]);

  const tip = mastTip();
  const mast = { left: percent(tip.x), top: percent(tip.y) } as CSSProperties;
  return (
    <div className={styles.glass} ref={box} aria-hidden="true">
      <canvas ref={nightCanvas} className={styles.layer} />
      <span className={still ? styles.mastStill : styles.mast} style={mast} />
      <canvas ref={rainCanvas} className={styles.layer} />
      <canvas ref={fogCanvas} className={styles.layer} />
    </div>
  );
}
