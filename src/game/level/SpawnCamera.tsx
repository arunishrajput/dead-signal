import type { LevelDef } from '@content/schemas/level.schema';
import { exposeDebug } from '@engine/debug/ds';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

// GDD §7.1 standing eye height. Temporary: the player rig owns the camera from P2.3/P2.5.
const EYE_HEIGHT_M = 1.62;
const DEG = Math.PI / 180;

/**
 * Stand-in until the player exists: puts the camera at the level's spawn, at eye height, and
 * exposes `__DS__.camera.set(position, target)` for overview screenshots.
 */
export function SpawnCamera({ level }: { readonly level: LevelDef }): null {
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const [x, y, z] = level.spawn.position;
    camera.position.set(x, y + EYE_HEIGHT_M, z);
    camera.rotation.set(0, level.spawn.yawDeg * DEG, 0);
    return exposeDebug('camera', {
      set: (position: readonly number[], target: readonly number[]) => {
        camera.position.set(position[0] ?? 0, position[1] ?? 0, position[2] ?? 0);
        camera.lookAt(target[0] ?? 0, target[1] ?? 0, target[2] ?? 0);
      },
    });
  }, [camera, level]);

  return null;
}
