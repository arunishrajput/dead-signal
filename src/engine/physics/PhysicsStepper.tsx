import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebugState } from '@engine/debug/ds';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';

/**
 * Steps Rapier from the scheduler's `fixed` phase (ARCHITECTURE §6, §12). Mount inside
 * `<Physics paused timeStep="vary">`: `paused` stops Rapier's own frame loop, and `"vary"` makes
 * `step(dt)` advance exactly `dt` instead of running a second accumulator.
 * `__DS__.state().physics` reports the steps taken, for the fixed-rate checks.
 */
export function PhysicsStepper(): null {
  const scheduler = useScheduler();
  const { step, world } = useRapier();

  useEffect(() => {
    let steps = 0;
    let simulatedS = 0;
    const removers = [
      scheduler.register({
        id: 'physics.step',
        phase: 'fixed',
        enabled: true,
        update: (_, dtS) => {
          step(dtS);
          steps += 1;
          simulatedS += dtS;
        },
      }),
      exposeDebugState('physics', () => ({
        steps,
        simulatedS,
        colliders: world.colliders.len(),
      })),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, [scheduler, step, world]);
  return null;
}
