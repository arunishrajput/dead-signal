/**
 * The Pishach's skin (P14.4): one TSL node material over the mesh's vertex colours
 * (`body-geometry.ts`). Rain soaks in like the Chudail's skin (`body/body-materials.ts`, after
 * Lagarde as in `engine/render/tsl/wetness.ts`): the pores fill first (the ash-grey darkens), then
 * a film forms (the roughness drops, a wet sheen in the torch). The eyes throw light back
 * (eyeshine): an emissive glint strongest where they face the viewer, the torch at the camera.
 */
import type { PishachBodyTuning } from '@content/creatures/pishach';
import { attribute, clamp, color, float, max, mix, normalView, pow, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { FrontSide, MeshStandardNodeMaterial } from 'three/webgpu';

/** Albedo multiplier of a fully porous, soaked surface, and a water film's roughness (wetness.ts). */
const SOAKED_DARKENING = 0.35;
const WATER_ROUGHNESS = 0.08;

/** `wetness` is the weather's uniform (or a constant node without the weather). */
export function createPishachMaterial(
  t: PishachBodyTuning['look'],
  wetness: Node<'float'>,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = 'pishach-skin';
  const albedo = attribute('color', 'vec3');
  const eye = attribute('_eye', 'float');
  const wet = clamp(wetness, 0, 1);
  const porosity = float(t.porosity);
  const absorb = clamp(wet.mul(porosity).mul(2), 0, 1);
  const darken = mix(float(1), float(SOAKED_DARKENING), absorb);
  const film = clamp(wet.sub(t.porosity * 0.4).div(1 - t.porosity * 0.4), 0, 1).mul(t.film);
  m.colorNode = vec4(albedo.mul(darken), 1);
  // The eyes are wet and smooth whatever the weather.
  m.roughnessNode = mix(mix(float(t.roughness), float(WATER_ROUGHNESS), film), float(0.15), eye);
  m.metalnessNode = float(0);
  const facing = pow(max(normalView.z, 0), t.eyeshine.power);
  m.emissiveNode = color(t.eyeshine.color).mul(eye.mul(facing).mul(t.eyeshine.strength));
  m.side = FrontSide;
  return m;
}
