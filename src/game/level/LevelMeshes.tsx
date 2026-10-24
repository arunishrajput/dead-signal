import type { LevelDef } from '@content/schemas/level.schema';
import type { SurfaceId } from '@content/world/surfaces';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { hillsGrid, levelMeshPositions, levelSolids } from './geometry';
import { createGreyboxMaterial } from './materials';

type Part = {
  readonly key: string;
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardNodeMaterial;
};

function buildParts(level: LevelDef): { parts: Part[]; materials: MeshStandardNodeMaterial[] } {
  const materials = new Map<SurfaceId, MeshStandardNodeMaterial>();
  const materialFor = (surface: SurfaceId): MeshStandardNodeMaterial => {
    let material = materials.get(surface);
    if (!material) {
      material = createGreyboxMaterial(level.palette[surface]);
      materials.set(surface, material);
    }
    return material;
  };
  const parts: Part[] = [];
  for (const [surface, positions] of levelMeshPositions(level)) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    // Non-indexed, so this gives flat normals: crisp greybox edges.
    geometry.computeVertexNormals();
    parts.push({ key: surface, geometry, material: materialFor(surface) });
  }
  levelSolids(level).hills.forEach((def, i) => {
    const grid = hillsGrid(def);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(grid.positions, 3));
    geometry.setIndex(new BufferAttribute(grid.indices, 1));
    geometry.computeVertexNormals();
    parts.push({ key: `hills-${i}`, geometry, material: materialFor(def.surface) });
  });
  return { parts, materials: [...materials.values()] };
}

/** The level's static geometry: one merged mesh (one draw call) per surface, plus the hills. */
export function LevelMeshes({ level }: { readonly level: LevelDef }): ReactElement {
  const built = useMemo(() => buildParts(level), [level]);
  useEffect(
    () => () => {
      for (const part of built.parts) part.geometry.dispose();
      for (const material of built.materials) material.dispose();
    },
    [built],
  );
  return (
    <>
      {built.parts.map((part) => (
        <mesh
          key={part.key}
          geometry={part.geometry}
          material={part.material}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
}
