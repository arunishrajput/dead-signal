import { LOOKS } from '@content/world/looks';
import {
  attribute,
  color,
  float,
  mix,
  normalWorld,
  select,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';

/**
 * The terrain's shared material (TSL). Until the textured splat material (P4.7) it blends flat
 * colours by the chunk's ground weights (the `ground` attribute: grass, forest floor, mud,
 * gravel) and turns to rock on steep slopes.
 * Debug: `lodTint` (0–1) colours each chunk by its LOD (`mesh.userData.lod`: 0 red, 1 green,
 * 2 blue), to check LOD rings and seams.
 */
export type TerrainMaterial = {
  readonly material: MeshStandardNodeMaterial;
  readonly lodTint: UniformNode<'float', number>;
  dispose(): void;
};

/** Slope (1 − normal.y) where rock starts and where it has taken over. */
const ROCK_FROM = 0.22;
const ROCK_FULL = 0.42;

export function createTerrainMaterial(): TerrainMaterial {
  const ground = attribute('ground', 'vec4');
  const { grass, forestFloor, mud, gravel } = LOOKS.ground;
  const blended = color(grass)
    .mul(ground.x)
    .add(color(forestFloor).mul(ground.y))
    .add(color(mud).mul(ground.z))
    .add(color(gravel).mul(ground.w));
  const rocky = smoothstep(ROCK_FROM, ROCK_FULL, float(1).sub(normalWorld.y));
  const albedo = mix(blended, color(LOOKS.stone), rocky);

  const lodTint = uniform(0);
  const lod = uniform(0).onObjectUpdate(({ object }) => {
    const value: unknown = object?.userData.lod;
    return typeof value === 'number' ? value : 0;
  });
  const lodColor = select(
    lod.lessThan(0.5),
    vec3(0.9, 0.25, 0.2),
    select(lod.lessThan(1.5), vec3(0.25, 0.8, 0.3), vec3(0.25, 0.4, 0.95)),
  );

  const material = new MeshStandardNodeMaterial();
  material.name = 'terrain';
  material.colorNode = mix(albedo, lodColor, lodTint);
  material.roughness = 0.95;
  material.metalness = 0;
  return { material, lodTint, dispose: () => material.dispose() };
}
