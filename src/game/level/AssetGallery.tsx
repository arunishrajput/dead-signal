import type { Vec3Tuple } from '@content/schemas/level.schema';
import { VIEWER_TUNING } from '@content/tuning/viewer';
import { instantiateModel } from '@engine/assets';
import { createTextureSetMaterial } from '@engine/render/tsl/texture-set';
import { useAssets } from '@game/assets/AssetProvider';
import { useModel, useTextureSet } from '@game/assets/useAsset';
import type { AssetId } from '@generated/assets';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import type { Object3D } from 'three/webgpu';
import { Mesh } from 'three/webgpu';

type GalleryProps = {
  /** Centre of the row, on the ground; exhibits face +z. */
  readonly origin: Vec3Tuple;
};

/** Every model and texture set in the registry, in id order, in a row (the asset viewer). */
export function AssetGallery({ origin }: GalleryProps): ReactElement {
  const { registry } = useAssets();
  const ids = registry.ids.filter((id) => {
    const type = registry.get(id).type;
    return type === 'model' || type === 'texture';
  });
  const { spacingM } = VIEWER_TUNING;
  const start = origin[0] - ((ids.length - 1) * spacingM) / 2;
  return (
    <group>
      {ids.map((id, i) => {
        const position: Vec3Tuple = [start + i * spacingM, origin[1], origin[2]];
        return registry.get(id).type === 'model' ? (
          <ModelExhibit key={id} id={id} position={position} />
        ) : (
          <TextureExhibit key={id} id={id} position={position} />
        );
      })}
    </group>
  );
}

type ExhibitProps = { readonly id: AssetId; readonly position: Vec3Tuple };

function ModelExhibit({ id, position }: ExhibitProps): ReactElement | null {
  const model = useModel(id);
  const object = useMemo((): Object3D | null => {
    if (model === null) return null;
    const copy = instantiateModel(model);
    copy.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return copy;
  }, [model]);
  // The geometry and materials belong to the asset cache: R3F must not dispose them.
  return object ? <primitive object={object} position={position} dispose={null} /> : null;
}

function TextureExhibit({ id, position }: ExhibitProps): ReactElement | null {
  const set = useTextureSet(id);
  const { panelSizeM, panelLiftM } = VIEWER_TUNING;
  const material = useMemo(
    () =>
      set
        ? createTextureSetMaterial(set, { repeat: panelSizeM / (set.sizeM ?? panelSizeM) })
        : null,
    [set],
  );
  // The material is ours (the textures are the cache's).
  useEffect(() => () => material?.dispose(), [material]);
  if (material === null) return null;
  return (
    <mesh
      position={[position[0], position[1] + panelLiftM + panelSizeM / 2, position[2]]}
      material={material}
      castShadow
      receiveShadow
    >
      <planeGeometry args={[panelSizeM, panelSizeM]} />
    </mesh>
  );
}
