/**
 * Weathering layers as TSL nodes (ARCHITECTURE §9.1): grime, rust, peeling paint and moss over a
 * base surface. Masks come from world-space MaterialX noise, so neighbouring objects weather
 * differently and nothing repeats. Each layer takes a {@link SurfaceNodes} and returns a new one,
 * so layers chain: `moss(grime(base, …), …)`.
 *
 * Cost: each mask is a few octaves of 3D gradient noise per pixel. Fine for props and walls;
 * bake to textures if a layer shows up in the GPU timings at scale.
 */

import {
  float,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { Color } from 'three/webgpu';

export type SurfaceNodes = {
  readonly color: Node<'vec3'>;
  readonly roughness: Node<'float'>;
  readonly metalness: Node<'float'>;
};

type Num = number | Node<'float'>;
type Hex = string;

const f = (v: Num): Node<'float'> => (typeof v === 'number' ? float(v) : v);

/** A `#rrggbb` sRGB colour as a linear vec3 (Color converts to the working space). */
export function rgb(hex: Hex): Node<'vec3'> {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
}

/** A base surface from constants. */
export function surface(hex: Hex, roughness: Num, metalness: Num = 0): SurfaceNodes {
  return { color: rgb(hex), roughness: f(roughness), metalness: f(metalness) };
}

/**
 * Fractal noise remapped to [0, 1], sampled in world space at `scaleM` metres per feature;
 * `offset` decorrelates layers that share a scale.
 */
export function noise01(
  scaleM: number,
  octaves = 4,
  offset = 0,
  position: Node<'vec3'> = positionWorld,
): Node<'float'> {
  const p = position.div(scaleM).add(vec3(offset * 17.13, offset * 5.71, offset * 11.37));
  // MaterialX fractal noise sums ±1 octaves with halving amplitude: about ±0.9 in practice.
  return mx_fractal_noise_float(p, octaves).mul(0.55).add(0.5).clamp(0, 1);
}

/** 1 where noise exceeds the uncovered share: `coverage` 0 → nothing, 1 → everything. */
export function coverageMask(noise: Node<'float'>, coverage: Num, softness = 0.08): Node<'float'> {
  const t = float(1).sub(f(coverage));
  return smoothstep(t.sub(softness), t.add(softness), noise);
}

function blend(a: SurfaceNodes, b: SurfaceNodes, mask: Node<'float'>): SurfaceNodes {
  return {
    color: mix(a.color, b.color, mask),
    roughness: mix(a.roughness, b.roughness, mask),
    metalness: mix(a.metalness, b.metalness, mask),
  };
}

export type GrimeOptions = {
  /** Overall strength, 0–1. */
  readonly amount: Num;
  readonly color: Hex;
  /** Size of the dirt patches. */
  readonly scaleM: number;
  /** Splash-back from the ground: dirt rising this high above the object's base (local y = 0). */
  readonly groundM: number;
  /**
   * The object-space position the splash-back is measured in (default `positionLocal`). Instanced
   * meshes pass `positionGeometry`: their `positionLocal` already includes the instance transform.
   */
  readonly local?: Node<'vec3'>;
};

/**
 * Grime: patchy dirt, a darker band rising from the ground (rain splash-back, kicked-up mud) and
 * rain streaks running down vertical faces.
 */
export function grime(base: SurfaceNodes, o: GrimeOptions): SurfaceNodes {
  const patches = coverageMask(noise01(o.scaleM, 4, 1), 0.45, 0.25);
  const ground = float(1)
    .sub(smoothstep(0, o.groundM, (o.local ?? positionLocal).y))
    .mul(noise01(o.scaleM * 0.3, 3, 2).add(0.4));
  // Streaks: noise stretched 12× vertically, only on walls (fading as faces turn upward).
  const stretched = positionWorld.mul(vec3(1, 1 / 12, 1));
  const streaks = coverageMask(noise01(o.scaleM * 0.15, 3, 3, stretched), 0.35, 0.15).mul(
    float(1).sub(normalWorld.y.abs()),
  );
  const mask = patches.mul(0.6).max(ground).max(streaks.mul(0.7)).clamp(0, 1).mul(f(o.amount));
  // Dirt is the grime colour over a darkened base, so it reads on light and dark surfaces alike.
  const dirt = {
    color: mix(base.color.mul(0.45), rgb(o.color), 0.6),
    roughness: float(0.95),
    metalness: float(0),
  };
  return blend(base, dirt, mask);
}

export type RustOptions = {
  /** Share of the surface rusted, 0–1. */
  readonly coverage: Num;
  readonly dark: Hex;
  readonly light: Hex;
  readonly scaleM: number;
};

/**
 * Rust on metal: blotches grown from noise, darker at their cores, orange at the fresh edges;
 * rusted areas lose their metalness and go rough.
 */
export function rust(base: SurfaceNodes, o: RustOptions): SurfaceNodes {
  const n = noise01(o.scaleM, 5, 4);
  const mask = coverageMask(n, o.coverage, 0.06);
  // Core vs edge of each blotch: how far past the threshold the noise goes, with fine variation.
  const depth = smoothstep(0, 0.25, n.sub(float(1).sub(f(o.coverage)))).mul(
    noise01(o.scaleM * 0.2, 3, 5).add(0.3),
  );
  const rusted = {
    color: mix(rgb(o.light), rgb(o.dark), depth.clamp(0, 1)),
    roughness: float(0.88),
    metalness: float(0.05),
  };
  return blend(base, rusted, mask);
}

export type PeelingPaintOptions = {
  /** Share of the paint that has flaked off, 0–1. */
  readonly peeled: Num;
  readonly scaleM: number;
  /** Darkening of the under-layer just outside each flake (the shadow of the paint lip). */
  readonly edgeShadow: number;
};

/**
 * Peeling paint (GDD §13: pastel lime-wash flaking off plaster): crisp-edged flakes where the
 * `under` layer shows, with a thin shadow along each flake's edge.
 */
export function peelingPaint(
  paint: SurfaceNodes,
  under: SurfaceNodes,
  o: PeelingPaintOptions,
): SurfaceNodes {
  const n = noise01(o.scaleM, 5, 6);
  const t = f(o.peeled);
  // Hard flake edges: a narrow smoothstep.
  const bare = coverageMask(n, t, 0.015);
  // A band just inside the bare side of the edge.
  const lip = coverageMask(n, t.sub(0.04), 0.015).sub(bare).abs();
  const shadowed = { ...under, color: under.color.mul(float(1).sub(lip.mul(o.edgeShadow))) };
  return blend(paint, shadowed, bare);
}

export type MossOptions = {
  readonly coverage: Num;
  readonly dark: Hex;
  readonly light: Hex;
  readonly scaleM: number;
  /** How strongly moss prefers faces that point up (0 = anywhere, 4 = tops only). */
  readonly upBias: number;
};

/** Moss: grows on up-facing faces in noisy cushions, two greens mixed by fine noise. */
export function moss(base: SurfaceNodes, o: MossOptions): SurfaceNodes {
  const up = normalWorld.y.mul(0.5).add(0.5).pow(o.upBias);
  const mask = coverageMask(noise01(o.scaleM, 4, 7).mul(up), o.coverage, 0.1);
  const growth = {
    color: mix(rgb(o.dark), rgb(o.light), noise01(o.scaleM * 0.15, 3, 8)),
    roughness: float(1),
    metalness: float(0),
  };
  return blend(base, growth, mask);
}
