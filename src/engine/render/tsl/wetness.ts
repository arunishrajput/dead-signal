/**
 * Wet surfaces (ARCHITECTURE §9.1; driven by the weather system's wetness uniform in P7).
 * After Lagarde, "Water drop 2b – Dynamic rain and its effects" (2013): water fills the pores of
 * rough, porous materials (plaster, soil, wood), so they darken; every surface gets a thin film
 * that makes it smoother and shinier. Metals and glazes (porosity 0) only gain the film.
 * P7.5 adds `wetMaterial` (wets any material's existing colour and roughness) and rain ripples for
 * puddles: rings spreading where drops land, as a normal.
 */

import {
  abs,
  cos,
  float,
  floor,
  fract,
  length,
  materialColor,
  materialRoughness,
  max,
  mix,
  normalize,
  pow,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { MeshLambertNodeMaterial, MeshStandardMaterial, Node } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { hash12 } from './hash';
import type { SurfaceNodes } from './weathering';

export type WetnessOptions = {
  /** 0 = dry, 1 = soaked; usually the weather's `wetness` uniform, times any local mask. */
  readonly wetness: Node<'float'>;
  /** How much water the material absorbs, 0 (metal, glass) to 1 (soil, raw plaster). */
  readonly porosity: number;
  /**
   * How far the water film goes, 0–1 (default 1): leaves and grass shed water, so their film
   * stays thin (a full one read as frost under the moon).
   */
  readonly film?: number;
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
    .clamp(0, 1)
    .mul(o.film ?? 1);
  return {
    color: base.color.mul(darken),
    roughness: mix(base.roughness, float(WATER_ROUGHNESS), film),
    metalness: base.metalness,
  };
}

/**
 * Wets a material in place: its colour (`colorNode`, or the material's colour) darkens and its
 * roughness (`roughnessNode`, or the material's) drops with the weather. Call it again after
 * replacing those nodes. Alpha is kept (foliage cut-outs); Lambert materials only darken.
 */
export function wetMaterial(
  material: MeshStandardNodeMaterial | MeshLambertNodeMaterial,
  o: WetnessOptions,
): void {
  const color = (material.colorNode as Node<'vec4'> | null) ?? vec4(materialColor, 1);
  const standard = 'roughness' in material;
  const roughness = standard
    ? ((material.roughnessNode as Node<'float'> | null) ?? materialRoughness)
    : float(1);
  const wet = wetSurface({ color: color.rgb, roughness, metalness: float(0) }, o);
  material.colorNode = vec4(wet.color, color.a);
  if (standard) material.roughnessNode = wet.roughness;
  material.needsUpdate = true;
}

export type RippleOptions = {
  /** Rain intensity 0–1: how many cells ring at once. */
  readonly rain: Node<'float'>;
  /** Seconds (the game's: ripples stop while paused). */
  readonly time: Node<'float'>;
  /** One ripple cell, m (a ring grows to ~0.45 of it). */
  readonly cellM: number;
  /** Rings a second per cell. */
  readonly rate: number;
  /** How steep the rings are (normal tilt per unit height). */
  readonly strength: number;
};

/** Two staggered grids of cells; each cell spawns rings at its own phase. */
const LAYERS = [
  { offset: [0, 0], scale: 1, salt: 0 },
  { offset: [0.37, 0.61], scale: 0.73, salt: 17 },
] as const;

/**
 * TSL: a world normal (y up) for a puddle at `xz`, rippled by rain: in each cell a drop lands at a
 * random spot and time, and a ring spreads from it and fades (a sine wave in its radius, its slope
 * the normal's tilt). Cells ring only as often as the rain is heavy. ALU only (no texture).
 */
export function rainRippleNormal(xz: Node<'vec2'>, o: RippleOptions): Node<'vec3'> {
  let gradient: Node<'vec2'> = vec2(0, 0);
  for (const layer of LAYERS) {
    const p = xz.div(o.cellM * layer.scale).add(vec2(layer.offset[0], layer.offset[1]));
    const cell = floor(p);
    const local = fract(p).sub(0.5);
    const centre = vec2(hash12(cell.add(layer.salt)), hash12(cell.add(layer.salt + 3.7)))
      .sub(0.5)
      .mul(0.3);
    const phase = hash12(cell.add(layer.salt + 9.1));
    const t = fract(o.time.mul(o.rate).add(phase));
    const on = hash12(cell.add(layer.salt + 5.3))
      .lessThan(o.rain)
      .select(float(1), float(0));
    const toCentre = local.sub(centre);
    const d = max(length(toCentre), 1e-4);
    const r = t.mul(0.45);
    // A few wavelengths across the ring's front, fading as it grows.
    const k = float(Math.PI * 2 * 6);
    const front = smoothstep(0.12, 0, abs(d.sub(r)));
    const slope = cos(d.sub(r).mul(k))
      .mul(front)
      .mul(pow(float(1).sub(t), 2));
    gradient = gradient.add(toCentre.div(d).mul(slope.mul(on)));
  }
  return normalize(vec3(gradient.x.mul(-o.strength), 1, gradient.y.mul(-o.strength)));
}

/**
 * A node material carrying a classic `MeshStandardMaterial`'s maps and values (a glTF model's,
 * shared through the asset cache), so it can be wetted without touching the shared one. The
 * caller owns (disposes) it; the textures stay shared.
 */
export function standardNodeMaterial(source: MeshStandardMaterial): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = `${source.name || 'model'} (wet)`;
  m.color.copy(source.color);
  m.map = source.map;
  m.roughness = source.roughness;
  m.roughnessMap = source.roughnessMap;
  m.metalness = source.metalness;
  m.metalnessMap = source.metalnessMap;
  m.normalMap = source.normalMap;
  m.normalScale.copy(source.normalScale);
  m.aoMap = source.aoMap;
  m.aoMapIntensity = source.aoMapIntensity;
  m.emissive.copy(source.emissive);
  m.emissiveMap = source.emissiveMap;
  m.emissiveIntensity = source.emissiveIntensity;
  m.alphaTest = source.alphaTest;
  m.transparent = source.transparent;
  m.opacity = source.opacity;
  m.side = source.side;
  m.vertexColors = source.vertexColors;
  m.flatShading = source.flatShading;
  return m;
}
