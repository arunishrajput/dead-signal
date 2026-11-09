import type { Settings } from '@game/stores/settings.store';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Frames to let pass before a heavy change (so "Applying…" is on screen) and after it. */
const FRAMES_BEFORE = 2;
const FRAMES_AFTER = 2;

export type HeavyApply = {
  /** True from a heavy change until two frames have run after it. */
  readonly applying: boolean;
  /** The quality the select should show while its change waits to apply. */
  readonly pendingQuality: Settings['quality'] | null;
  /** Runs `change` once "Applying…" has been drawn; changes made meanwhile run with it. */
  run(change: () => void, quality?: Settings['quality']): void;
};

/**
 * Settings changes that recompile every lit material (a tier switch: 1–7 s on WebGL, Known
 * Issues). The compile blocks the main thread inside the next rendered frame, so the note is
 * drawn first (two frames), then the change applies, and the note stays until two frames have
 * run after it: the first frame that runs after the change is the one that compiled.
 */
export function useHeavyApply(): HeavyApply {
  const [applying, setApplying] = useState(false);
  const [pendingQuality, setPendingQuality] = useState<Settings['quality'] | null>(null);
  const queue = useRef<Array<() => void>>([]);
  const frame = useRef(0);

  const flush = useCallback(() => {
    const changes = queue.current;
    queue.current = [];
    for (const change of changes) change();
  }, []);

  const run = useCallback(
    (change: () => void, quality?: Settings['quality']) => {
      queue.current.push(change);
      if (quality !== undefined) setPendingQuality(quality);
      setApplying(true);
      if (frame.current !== 0) return;
      let left = FRAMES_BEFORE;
      let applied = false;
      const tick = (): void => {
        left -= 1;
        if (left > 0) {
          frame.current = requestAnimationFrame(tick);
          return;
        }
        if (queue.current.length > 0) {
          // Before (again, for changes made while one applied): apply, then wait it out.
          flush();
          setPendingQuality(null);
          applied = true;
          left = FRAMES_AFTER;
          frame.current = requestAnimationFrame(tick);
          return;
        }
        frame.current = 0;
        if (applied) setApplying(false);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [flush],
  );

  // Closing the menu mid-wait still applies what was chosen.
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      flush();
    },
    [flush],
  );

  return { applying, pendingQuality, run };
}
