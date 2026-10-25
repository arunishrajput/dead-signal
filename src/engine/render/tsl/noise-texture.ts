/**
 * Texture noise for shaders (ARCHITECTURE §9.1): a tileable RGBA texture of smooth gradient noise
 * (four independent channels) and a small white-noise texture for per-cell randomness. One
 * texture fetch replaces a few hundred ALU ops of MaterialX's hashed noise per octave, so
 * materials that cover much of the screen (roads, vegetation) use these and keep the MaterialX
 * nodes for small props. Both textures are created once and shared by every material.
 */

import { periodicNoise2 } from '@engine/procgen/periodic-noise';
import { createRng } from '@engine/procgen/rng';
import { float, texture, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three/webgpu';

/** Texels per side of the noise texture, and noise cells across it (32 texels per cell). */
const NOISE_PX = 256;
const NOISE_CELLS = 8;
/** Texels per side of the white-noise texture. */
const HASH_PX = 64;

let noiseTexture: DataTexture | null = null;
let hashTexture: DataTexture | null = null;

function noiseMap(): DataTexture {
  if (noiseTexture) return noiseTexture;
  const rng = createRng('tsl', 'noise-texture');
  const data = new Uint8Array(NOISE_PX * NOISE_PX * 4);
  for (let c = 0; c < 4; c++) {
    const channel = periodicNoise2(NOISE_PX, NOISE_CELLS, rng.fork('channel', c));
    for (let i = 0; i < channel.length; i++) {
      const v = Math.round(((channel[i] ?? 0) * 0.5 + 0.5) * 255);
      data[i * 4 + c] = Math.min(255, Math.max(0, v));
    }
  }
  const tex = new DataTexture(data, NOISE_PX, NOISE_PX, RGBAFormat, UnsignedByteType);
  tex.name = 'noise';
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  noiseTexture = tex;
  return tex;
}

function hashMap(): DataTexture {
  if (hashTexture) return hashTexture;
  const rng = createRng('tsl', 'hash-texture');
  const data = new Uint8Array(HASH_PX * HASH_PX * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rng.next() * 256);
  const tex = new DataTexture(data, HASH_PX, HASH_PX, RGBAFormat, UnsignedByteType);
  tex.name = 'hash';
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  hashTexture = tex;
  return tex;
}

/**
 * Four independent channels of smooth noise in [0, 1] (mean ½, roughly ±0.35 typical) at
 * `scaleM` units per feature; `offset` decorrelates two samples of one scale. Tiles every
 * 8 × `scaleM`, which shifted samples and mixed scales hide. Inside a shader branch (`If`), pass
 * `level` (an explicit mip level): implicit LODs need uniform control flow.
 */
export function noiseTex(
  p: Node<'vec2'>,
  scaleM: number | Node<'float'>,
  offset = 0,
  level?: number,
): Node<'vec4'> {
  const scale = typeof scaleM === 'number' ? float(scaleM) : scaleM;
  const uv = p.div(scale.mul(NOISE_CELLS)).add(vec2(offset * 0.371, offset * 0.619));
  const sample = texture(noiseMap(), uv);
  return level === undefined ? sample : sample.level(float(level));
}

/** Four random values in [0, 1) for an integer cell (repeats every 64 cells). */
export function cellHash(cell: Node<'vec2'>): Node<'vec4'> {
  return texture(hashMap(), cell.add(0.5).div(HASH_PX));
}
