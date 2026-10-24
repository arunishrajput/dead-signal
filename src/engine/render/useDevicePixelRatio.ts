import { useEffect, useState } from 'react';

/**
 * `window.devicePixelRatio`, updated when it changes (browser zoom, moving to another display).
 * Neither resizes the canvas, so a resize observer would miss it; a resolution media query
 * matching the current ratio stops matching instead.
 */
export function useDevicePixelRatio(): number {
  const [ratio, setRatio] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    let query: MediaQueryList | null = null;
    const watch = (): void => {
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      query.addEventListener('change', onChange, { once: true });
    };
    const onChange = (): void => {
      setRatio(window.devicePixelRatio || 1);
      watch();
    };
    watch();
    return () => query?.removeEventListener('change', onChange);
  }, []);
  return ratio;
}
