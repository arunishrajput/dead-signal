import { mrt, output, vec4 } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';
import { BlendMode, MaterialBlending } from 'three/webgpu';

const MATERIAL_BLENDING = new BlendMode(MaterialBlending);

/**
 * For a blended (transparent) material: leaves the scene pass's velocity (P8.3, TRAA on Ultra) to
 * whatever is behind it. three writes every MRT attachment but the colour without blending, so a
 * rain streak would stamp its own fall over the road's motion and the TRAA would smear the road
 * along the rain. Here the material writes velocity (0, 0, 0, 0) blended like its colour: alpha 0
 * under normal blending and nothing added under additive, either way the velocity below stays.
 * `output` is listed too, so without a scene MRT (other tiers, other passes) the material still
 * writes its colour.
 */
export function keepSceneVelocity(material: NodeMaterial): void {
  material.mrtNode = mrt({ output, velocity: vec4(0) }).setBlendMode('velocity', MATERIAL_BLENDING);
}
