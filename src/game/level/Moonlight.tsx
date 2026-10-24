import type { LevelDef } from '@content/schemas/level.schema';
import type { ReactElement } from 'react';

type MoonDef = LevelDef['lighting']['moon'];

// Depth bias against acne on the flat greybox faces; normal bias handles the grazing slopes.
const SHADOW_BIAS = -0.0004;
const SHADOW_NORMAL_BIAS = 0.03;
const SHADOW_NEAR_M = 0.5;

/**
 * The level's moonlight: one shadowed directional light shining from `position` toward the
 * origin, its shadow map sized by the quality tier (three resizes it live). Cascades come with
 * the time-of-day lighting (P6).
 */
export function Moonlight({
  moon,
  mapSize,
}: {
  readonly moon: MoonDef;
  readonly mapSize: number;
}): ReactElement {
  const extent = moon.shadowHalfExtentM;
  const far = Math.hypot(...moon.position) + extent;
  return (
    <directionalLight
      color={moon.color}
      intensity={moon.intensity}
      position={moon.position}
      castShadow
      shadow-mapSize-width={mapSize}
      shadow-mapSize-height={mapSize}
      shadow-camera-left={-extent}
      shadow-camera-right={extent}
      shadow-camera-top={extent}
      shadow-camera-bottom={-extent}
      shadow-camera-near={SHADOW_NEAR_M}
      shadow-camera-far={far}
      shadow-bias={SHADOW_BIAS}
      shadow-normalBias={SHADOW_NORMAL_BIAS}
    />
  );
}
