// Phase 1 stand-in for the world: replaced by the player greybox (P2) and terrain (P4).
import { exposeDebug } from '@engine/debug/ds';
import { PhysicsStepper } from '@engine/physics/PhysicsStepper';
import { Physics } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { PhysicsDrop } from './PhysicsDrop';
import { SpinningCube } from './SpinningCube';

const SUN_POSITION = [4, 8, 5] as const;

export function DemoScene(): ReactElement {
  // Ready once Rapier's WASM has loaded and the bodies exist (PhysicsDrop mounts after Suspense).
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    if (!ready) return;
    // The data attribute is read by the current smoke spec; P1.10 moves it to __DS__.ready.
    document.body.dataset.ready = 'true';
    const unexpose = exposeDebug('ready', true);
    return () => {
      unexpose();
      delete document.body.dataset.ready;
    };
  }, [ready]);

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
