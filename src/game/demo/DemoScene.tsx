// Phase 1 stand-in for the world: replaced by the player greybox (P2) and terrain (P4).
import { PhysicsStepper } from '@engine/physics/PhysicsStepper';
import { Physics } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { Suspense, useCallback } from 'react';
import { PhysicsDrop } from './PhysicsDrop';
import { SpinningCube } from './SpinningCube';

const SUN_POSITION = [4, 8, 5] as const;

export function DemoScene(): ReactElement {
  const markReady = useCallback(() => {
    // Placeholder for `__DS__.ready` (P1.8); the E2E smoke spec waits on it.
    document.body.dataset.ready = 'true';
  }, []);

  return (
    <>
      <color attach="background" args={['#0b0d10']} />
      <ambientLight intensity={0.35} />
      <directionalLight position={SUN_POSITION} intensity={2.2} castShadow />
      <SpinningCube />
      <Suspense fallback={null}>
        <Physics paused timeStep="vary">
          <PhysicsStepper />
          <PhysicsDrop onReady={markReady} />
        </Physics>
      </Suspense>
    </>
  );
}
