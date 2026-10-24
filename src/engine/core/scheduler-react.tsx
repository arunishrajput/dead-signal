import { useFrame } from '@react-three/fiber';
import { createContext, useContext } from 'react';
import type { Scheduler } from './scheduler';

/** The running game's scheduler, provided inside the R3F Canvas. */
export const SchedulerContext = createContext<Scheduler | null>(null);

export function useScheduler(): Scheduler {
  const scheduler = useContext(SchedulerContext);
  if (!scheduler) throw new Error('useScheduler() needs a <SchedulerContext> provider');
  return scheduler;
}

/** Positive priority: R3F then skips its own `gl.render()`, and the `render` phase renders. */
const DRIVER_PRIORITY = 1;

/**
 * The single `useFrame` of the game (ARCHITECTURE §6): runs one scheduler frame per R3F frame.
 * Mount exactly one, inside the Canvas.
 */
export function SchedulerDriver({ scheduler }: { readonly scheduler: Scheduler }): null {
  useFrame((_, deltaS) => scheduler.frame(deltaS), DRIVER_PRIORITY);
  return null;
}
