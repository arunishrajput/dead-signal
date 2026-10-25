/**
 * Wet surfaces (ARCHITECTURE §9.1; driven by the weather system's wetness uniform in P7).
 * After Lagarde, "Water drop 2b – Dynamic rain and its effects" (2013): water fills the pores of
 * rough, porous materials (plaster, soil, wood), so they darken; every surface gets a thin film
 * that makes it smoother and shinier. Metals and glazes (porosity 0) only gain the film.
 */

import { float, mix } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { SurfaceNodes } from './weathering';

export type WetnessOptions = {
  /** 0 = dry, 1 = soaked; usually the weather's `wetness` uniform, times any local mask. */
  readonly wetness: Node<'float'>;
  /** How much water the material absorbs, 0 (metal, glass) to 1 (soil, raw plaster). */
  readonly porosity: number;
};

/** Albedo multiplier when a fully porous material is soaked (Lagarde's measured range ~0.2–0.5). */
const SOAKED_DARKENING = 0.35;
/** Roughness of a water film. */
const WATER_ROUGHNESS = 0.08;

export function wetSurface(base: SurfaceNodes, o: WetnessOptions): SurfaceNodes {
  const wet = o.wetness.clamp(0, 1);
  // Darkening follows absorption; it saturates early (pores fill before a film forms).
  const absorb = wet.mul(o.porosity).mul(2).clamp(0, 1);
  const darken = mix(float(1), float(SOAKED_DARKENING), absorb);
  // The film builds later: porous materials soak it up first.
  const film = wet
    .sub(o.porosity * 0.4)
    .div(1 - o.porosity * 0.4)
    .clamp(0, 1);
  return {
    color: base.color.mul(darken),
    roughness: mix(base.roughness, float(WATER_ROUGHNESS), film),
    metalness: base.metalness,
  };
}
