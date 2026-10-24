import { CuboidCollider, RigidBody } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import { MeshStandardNodeMaterial } from 'three/webgpu';

// Rapier's CuboidArgs is a mutable tuple, so this one can't be `as const`.
const GROUND_HALF_EXTENTS: [number, number, number] = [10, 0.1, 10];
const GROUND_COLLIDER_POS = [0, -0.1, 0] as const;
const GROUND_ROTATION = [-Math.PI / 2, 0, 0] as const;
const GROUND_SIZE = [20, 20] as const;
const DROP_POSITION = [1.5, 6, 0] as const;
const DROP_ROTATION = [0.4, 0.2, 0.3] as const;
const BOX_ARGS = [1, 1, 1] as const;

type PhysicsDropProps = {
  /** Called once the bodies are mounted, i.e. after the Rapier WASM module has loaded. */
  readonly onReady: () => void;
};

/** A box falling onto a fixed ground slab: proves the Rapier WASM loads and steps. */
export function PhysicsDrop({ onReady }: PhysicsDropProps): ReactElement {
  const groundMaterial = useMemo(
    () => new MeshStandardNodeMaterial({ color: 0x3a3d33, roughness: 0.95 }),
    [],
  );
  const boxMaterial = useMemo(
    () => new MeshStandardNodeMaterial({ color: 0xb8ad8a, roughness: 0.7 }),
    [],
  );
  useEffect(
    () => () => {
      groundMaterial.dispose();
      boxMaterial.dispose();
    },
    [groundMaterial, boxMaterial],
  );

  useEffect(() => onReady(), [onReady]);

  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={GROUND_HALF_EXTENTS} position={GROUND_COLLIDER_POS} />
        <mesh rotation={GROUND_ROTATION} material={groundMaterial} receiveShadow>
          <planeGeometry args={GROUND_SIZE} />
        </mesh>
      </RigidBody>
      <RigidBody
        position={DROP_POSITION}
        rotation={DROP_ROTATION}
        colliders="cuboid"
        restitution={0.3}
      >
        <mesh material={boxMaterial} castShadow>
          <boxGeometry args={BOX_ARGS} />
        </mesh>
      </RigidBody>
    </>
  );
}
