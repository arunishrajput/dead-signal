import { useScheduler } from '@engine/core/scheduler-react';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';

/**
 * Steps Rapier from the scheduler's `fixed` phase (ARCHITECTURE §6, §12). Mount inside
 * `<Physics paused timeStep="vary">`: `paused` stops Rapier's own frame loop, and `"vary"` makes
 * `step(dt)` advance exactly `dt` instead of running a second accumulator.
 */
export function PhysicsStepper(): null {
  const scheduler = useScheduler();
  const { step } = useRapier();

  useEffect(
    () =>
      scheduler.register({
        id: 'physics.step',
        phase: 'fixed',
        enabled: true,
        update: (_, dtS) => step(dtS),
      }),
    [scheduler, step],
  );
  return null;
}
