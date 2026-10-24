// Phase 1 stand-in for the world: replaced by the player greybox (P2) and terrain (P4).
import { PhysicsStepper } from '@engine/physics/PhysicsStepper';
import { Physics } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { Suspense } from 'react';
import { PhysicsDrop } from './PhysicsDrop';
import { SpinningCube } from './SpinningCube';

const SUN_POSITION = [4, 8, 5] as const;

type DemoSceneProps = {
  /** Rapier's WASM has loaded and the bodies exist (PhysicsDrop mounts after Physics suspends). */
  readonly onReady: () => void;
};

export function DemoScene({ onReady }: DemoSceneProps): ReactElement {
  return (
    <>
      <color attach="background" args={['#0b0d10']} />
      <ambientLight intensity={0.35} />
      <directionalLight position={SUN_POSITION} intensity={2.2} castShadow />
      <SpinningCube />
      <Suspense fallback={null}>
        <Physics paused timeStep="vary">
          <PhysicsStepper />
          <PhysicsDrop onReady={onReady} />
        </Physics>
      </Suspense>
    </>
  );
}
