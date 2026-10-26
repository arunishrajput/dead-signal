/**
 * Cheap ALU hashes for shaders that can't spare a texture (P7.2/P7.5: the fog and rain ripples run
 * on materials, like the near terrain, that already sample all 16 fragment textures). The classic
 * sine hash: fine for the few hundred cells a pattern spans, not for large coordinates.
 */
import { dot, fract, sin, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

const HASH = [127.1, 311.7] as const;
const HASH_SCALE = 43758.5453;

/** TSL: a pseudo-random value in [0, 1) for a cell (or any 2D point). */
export function hash12(cell: Node<'vec2'>): Node<'float'> {
  return fract(sin(dot(cell, vec2(HASH[0], HASH[1]))).mul(HASH_SCALE));
}

/** CPU twin of {@link hash12}. */
export function hash12Cpu(x: number, y: number): number {
  const v = Math.sin(x * HASH[0] + y * HASH[1]) * HASH_SCALE;
  return v - Math.floor(v);
}
