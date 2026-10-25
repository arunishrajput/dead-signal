import type { Vec3Tuple } from '@content/schemas/level.schema';
import { MATERIAL_BALL_TUNING } from '@content/tuning/viewer';
import { useTextureSet } from '@game/assets/useAsset';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import { SphereGeometry } from 'three/webgpu';
import type { BallId } from './material-balls';
import { BALL_IDS, createBallMaterial } from './material-balls';

type MaterialBallsProps = {
  /** Centre of the row, on the ground; balls rest on it. */
  readonly origin: Vec3Tuple;
};

/**
 * One ball per TSL node (`?level=materials`): triplanar, grime, rust, peeling paint, moss, wetness
 * and dither fade.
 */
export function MaterialBalls({ origin }: MaterialBallsProps): ReactElement {
  const { radiusM, spacingM, segments } = MATERIAL_BALL_TUNING;
  // Tuning is module data, so the geometry is built once per mount.
  const geometry = useMemo(() => new SphereGeometry(radiusM, segments, segments / 2), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const start = origin[0] - ((BALL_IDS.length - 1) * spacingM) / 2;
  return (
    <group>
      {BALL_IDS.map((id, i) => (
        <Ball
          key={id}
          id={id}
          geometry={geometry}
          position={[start + i * spacingM, origin[1] + radiusM, origin[2]]}
        />
      ))}
    </group>
  );
}

type BallProps = {
  readonly id: BallId;
  readonly geometry: SphereGeometry;
  readonly position: Vec3Tuple;
};

function Ball({ id, geometry, position }: BallProps): ReactElement | null {
  const forestFloor = useTextureSet(id === 'triplanar' ? 'tex/forest-floor-01' : null);
  const material = useMemo(() => createBallMaterial(id, forestFloor), [id, forestFloor]);
  useEffect(() => () => material?.dispose(), [material]);
  if (material === null) return null;
  return (
    <mesh
      name={`ball:${id}`}
      geometry={geometry}
      material={material}
      position={position}
      castShadow
      receiveShadow
    />
  );
}
