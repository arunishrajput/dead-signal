/**
 * The Chudail's materials (P13.5): TSL node materials over the model's vertex colours. The model
 * carries a cloth share per vertex (`_share`: 0 skin, 0.35 hair, 1 cloth; `scripts/blender/
 * chudail.py`) that sets the roughness and how the rain soaks in: skin barely darkens and gets a
 * thin film, the off-white cloth darkens a lot and takes a dull sheen (GDD §6.3, after
 * `engine/render/tsl/wetness.ts`'s Lagarde model, with porosity per vertex). Two materials: `skin`
 * (body, front faces) and `drape` (skirt, pallu, hair; both sides).
 */
import type { ChudailBodyTuning } from '@content/creatures/chudail-body';
import { attribute, clamp, float, mix, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { DoubleSide, FrontSide, MeshStandardNodeMaterial } from 'three/webgpu';

/** Albedo multiplier of a fully porous, soaked surface, and a water film's roughness (wetness.ts). */
const SOAKED_DARKENING = 0.35;
const WATER_ROUGHNESS = 0.08;

export type BodyMaterials = {
  readonly skin: MeshStandardNodeMaterial;
  readonly drape: MeshStandardNodeMaterial;
  dispose(): void;
};

function bodyMaterial(
  t: ChudailBodyTuning['material'],
  wetness: Node<'float'>,
  doubleSided: boolean,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  const albedo = attribute('color', 'vec3');
  const share = attribute('_share', 'float');
  const porosity = mix(float(t.skinPorosity), float(t.clothPorosity), share);
  const wet = clamp(wetness, 0, 1);
  // Pores fill first (darkening), then a film forms; cloth's film stays a dull sheen.
  const absorb = clamp(wet.mul(porosity).mul(2), 0, 1);
  const darken = mix(float(1), float(SOAKED_DARKENING), absorb);
  const filmReach = mix(float(1), float(t.clothFilm), share);
  const film = clamp(wet.sub(porosity.mul(0.4)).div(porosity.mul(-0.4).add(1)), 0, 1).mul(
    filmReach,
  );
  const rough = mix(float(t.skinRoughness), float(t.clothRoughness), share);
  m.colorNode = vec4(albedo.mul(darken), 1);
  m.roughnessNode = mix(rough, float(WATER_ROUGHNESS), film);
  m.metalnessNode = float(0);
  m.side = doubleSided ? DoubleSide : FrontSide;
  return m;
}

/** `wetness` is the weather's uniform (or a constant node in test levels). */
export function createBodyMaterials(
  t: ChudailBodyTuning['material'],
  wetness: Node<'float'>,
): BodyMaterials {
  const skin = bodyMaterial(t, wetness, false);
  const drape = bodyMaterial(t, wetness, true);
  return {
    skin,
    drape,
    dispose() {
      skin.dispose();
      drape.dispose();
    },
  };
}
