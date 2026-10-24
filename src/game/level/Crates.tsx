import type { LevelDef } from '@content/schemas/level.schema';
import { COLLISION } from '@engine/physics/groups';
import { RigidBody } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import { BoxGeometry } from 'three/webgpu';
import { createGreyboxMaterial } from './materials';

const DEG = Math.PI / 180;

/** Dynamic wooden crates: something for the player to bump and push. Mount inside `<Physics>`. */
export function Crates({ level }: { readonly level: LevelDef }): ReactElement {
  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => createGreyboxMaterial(level.palette.wood), [level]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  // Stable per-crate props (R3F reconciles inline arrays on every render otherwise).
  const crates = useMemo(
    () =>
      level.crates.map((def, i) => ({
        key: `crate-${i}`,
        position: def.center,
        rotation: [0, def.yawDeg * DEG, 0] as const,
        scale: [def.size, def.size, def.size] as const,
      })),
    [level],
  );
  return (
    <>
      {crates.map((crate) => (
        <RigidBody
          key={crate.key}
          position={crate.position}
          rotation={crate.rotation}
          colliders="cuboid"
          collisionGroups={COLLISION.worldDynamic}
        >
          <mesh
            geometry={geometry}
            material={material}
            scale={crate.scale}
            castShadow
            receiveShadow
          />
        </RigidBody>
      ))}
    </>
  );
}
