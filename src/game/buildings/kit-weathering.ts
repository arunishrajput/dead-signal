import type { KitLooks } from '@content/schemas/kit.schema';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import type { SurfaceNodes } from '@engine/render/tsl/weathering';
import { coverageMask, rgb } from '@engine/render/tsl/weathering';
import { attribute, float, mix, normalWorld, smoothstep, uv, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * The kit's weathering layers (P10.1): the engine's grime, peeling-paint and moss
 * (`engine/render/tsl/weathering.ts`) re-cut for walls that fill the screen. Their masks come from
 * the shared noise texture over the batch's metre UVs (continuous across neighbouring pieces in a
 * plane) instead of MaterialX 3D noise: two fetches per mask instead of 4–5 octaves of hashed
 * gradient noise per pixel (ARCHITECTURE §9.1 texture noise). The looks follow the engine layers:
 * crisp flakes with a lip shadow, moss in cushions on up-facing faces, dirt rising from the ground
 * and streaking down outside faces.
 */

/** Spread of a two-fetch texture-noise sum, stretched to about MaterialX's `noise01` range. */
const STRETCH = 1.7;

/** Two octaves of texture noise in [0, 1] at `scaleM` metres per feature (channel per offset). */
export function kitNoise(scaleM: number, offset: number, at: Node<'vec2'> = uv()): Node<'float'> {
  const a = noiseTex(at, scaleM, offset);
  const b = noiseTex(at, scaleM * 0.41, offset + 0.5);
  return a.x.mul(0.65).add(b.y.mul(0.35)).sub(0.5).mul(STRETCH).add(0.5).clamp(0, 1);
}

function blend(a: SurfaceNodes, b: SurfaceNodes, mask: Node<'float'>): SurfaceNodes {
  return {
    color: mix(a.color, b.color, mask),
    roughness: mix(a.roughness, b.roughness, mask),
    metalness: mix(a.metalness, b.metalness, mask),
  };
}

type GrimeLook = KitLooks['masonry']['grime'];

/**
 * Grime: dirt patches, a band rising from the ground (splash-back, damp; the batch's `ground`
 * height), and rain streaks down outside faces (fading as faces turn up; × exposure).
 */
export function kitGrime(base: SurfaceNodes, g: GrimeLook, exposure: Node<'float'>): SurfaceNodes {
  const metres = uv();
  const height = attribute('ground', 'float');
  const n = noiseTex(metres, g.scaleM, 1);
  const patches = coverageMask(n.x, 0.4, 0.2);
  const band = float(1)
    .sub(smoothstep(0, g.groundM, height))
    .mul(n.y.add(0.45))
    .clamp(0, 1);
  // Streaks: noise stretched 12× along v (down a wall, down a roof's slope).
  const streak = noiseTex(vec2(metres.x, metres.y.div(12)), g.scaleM * 0.15, 3).z;
  const streaks = coverageMask(streak, 0.35, 0.12)
    .mul(float(1).sub(normalWorld.y.abs()))
    .mul(exposure)
    .mul(g.streaks);
  const mask = patches.mul(0.55).max(band).max(streaks.mul(0.75)).clamp(0, 1).mul(g.amount);
  const dirt = mix(base.color.mul(0.45), rgb(g.color), 0.6);
  return blend(base, { color: dirt, roughness: float(0.95), metalness: float(0) }, mask);
}

export type KitPeelOptions = {
  /** Share flaked off, 0–1. */
  readonly peeled: Node<'float'>;
  readonly scaleM: number;
  /** Darkening of the under-layer just outside each flake (the paint lip's shadow). */
  readonly edgeShadow: number;
};

/** Peeling paint: crisp-edged flakes where `under` shows, a thin shadow along each edge. */
export function kitPeel(paint: SurfaceNodes, under: SurfaceNodes, o: KitPeelOptions): SurfaceNodes {
  const n = kitNoise(o.scaleM, 6);
  const bare = coverageMask(n, o.peeled, 0.015);
  const lip = coverageMask(n, o.peeled.sub(0.04), 0.015).sub(bare).abs();
  const shadowed = { ...under, color: under.color.mul(float(1).sub(lip.mul(o.edgeShadow))) };
  return blend(paint, shadowed, bare);
}

type MossLook = KitLooks['masonry']['moss'];

/** Moss in cushions, preferring up-facing faces; `coverage` already × exposure. */
export function kitMoss(base: SurfaceNodes, look: MossLook, coverage: Node<'float'>): SurfaceNodes {
  const up = normalWorld.y.mul(0.5).add(0.5).pow(look.upBias);
  const mask = coverageMask(kitNoise(look.scaleM, 7).mul(up), coverage, 0.1);
  const tone = noiseTex(uv(), look.scaleM * 0.15, 8).w;
  const growth = mix(rgb(look.dark), rgb(look.light), tone);
  return blend(base, { color: growth, roughness: float(1), metalness: float(0) }, mask);
}
