import { lut3D } from 'three/addons/tsl/display/Lut3DNode.js';
import { Fn, luminance, mix, texture3D, uniform, vec3, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import {
  ClampToEdgeWrapping,
  Data3DTexture,
  LinearFilter,
  RGBAFormat,
  UnsignedByteType,
} from 'three/webgpu';
import { QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

type Rgb = readonly [r: number, g: number, b: number];

/** A display-space colour grade (sRGB values 0–1, after AgX). Identity: {@link IDENTITY_GRADE}. */
export type GradeParams = {
  /** Saturation of everything (1 unchanged, 0 grey). */
  readonly saturation: number;
  /**
   * How much of their saturation warm hues keep (red through amber: sodium lamps, the torch,
   * aviation lights): 0 graded like the rest, 1 untouched.
   */
  readonly warmKeep: number;
  /** Multipliers on the shadows and on the highlights (a split tone; [1, 1, 1] none). */
  readonly shadowTint: Rgb;
  readonly highlightTint: Rgb;
  /** An S-curve's strength about `pivot` (1 none; black stays black, white white). */
  readonly contrast: number;
  readonly pivot: number;
};

export const IDENTITY_GRADE: GradeParams = {
  saturation: 1,
  warmKeep: 0,
  shadowTint: [1, 1, 1],
  highlightTint: [1, 1, 1],
  contrast: 1,
  pivot: 0.5,
};

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const luma = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Hue in degrees (0 red, 120 green, 240 blue); 0 for greys. */
export function hueDeg(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d <= 1e-6) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** 1 for red through amber (≈ 340°–55°), easing out to 0 by 10° past either end. */
export function warmth(r: number, g: number, b: number): number {
  const h = hueDeg(r, g, b);
  const d = h > 180 ? h - 360 : h; // −180…180, red at 0
  return 1 - smooth(45, 65, d) - (1 - smooth(-30, -10, d));
}

const curve = (x: number, k: number, p: number): number =>
  x < p ? p * (x / p) ** k : 1 - (1 - p) * ((1 - x) / (1 - p)) ** k;

/** The grade applied to one display-space colour. Pure: the LUT is this, sampled. */
export function gradeColor(rgb: Rgb, p: GradeParams): Rgb {
  let [r, g, b] = rgb;
  // Saturation about the luma, warm hues spared.
  const l0 = luma(r, g, b);
  const s = p.saturation + (1 - p.saturation) * p.warmKeep * warmth(r, g, b);
  r = l0 + (r - l0) * s;
  g = l0 + (g - l0) * s;
  b = l0 + (b - l0) * s;
  // Split tone by brightness.
  const t = smooth(0, 1, clamp01(luma(r, g, b)));
  r *= p.shadowTint[0] + (p.highlightTint[0] - p.shadowTint[0]) * t;
  g *= p.shadowTint[1] + (p.highlightTint[1] - p.shadowTint[1]) * t;
  b *= p.shadowTint[2] + (p.highlightTint[2] - p.shadowTint[2]) * t;
  // S-curve per channel.
  return [
    curve(clamp01(r), p.contrast, p.pivot),
    curve(clamp01(g), p.contrast, p.pivot),
    curve(clamp01(b), p.contrast, p.pivot),
  ];
}

/** `size`³ RGBA8 texels of {@link gradeColor}: x is red, y green, z blue. */
export function buildGradeLut(p: GradeParams, size: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(size * size * size * 4);
  const step = 1 / (size - 1);
  let i = 0;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [r, g, b] = gradeColor([x * step, y * step, z * step], p);
        data[i++] = Math.round(r * 255);
        data[i++] = Math.round(g * 255);
        data[i++] = Math.round(b * 255);
        data[i++] = 255;
      }
    }
  }
  return data;
}

export type GradeEffect = PostEffect & {
  /** 0 ungraded … 1 the grade (a uniform: the fear desaturation and debug can lean on it). */
  readonly intensity: UniformNode<'float', number>;
  /** Drains the colour after the LUT: 0 none … 1 grey (P8.2's fear). */
  readonly desaturate: UniformNode<'float', number>;
  /** Rebuilds the LUT from new parameters (debug tuning; ~2 ms for 32³). */
  setParams(params: GradeParams): void;
  readonly params: GradeParams;
};

/**
 * The colour grade (ldr stage, P8.1b, every tier): a 3D LUT baked from {@link GradeParams} at load
 * and sampled with three's `Lut3DNode` (a 3D texture: WebGL2 has them too). A LUT, not the maths
 * inline: one texture read whatever the grade, and an authored LUT (Other Kalaghat) can replace it.
 */
export function createGradeEffect(initial: GradeParams, size = 32): GradeEffect {
  let params = initial;
  const lut = new Data3DTexture(buildGradeLut(params, size), size, size, size);
  lut.format = RGBAFormat;
  lut.type = UnsignedByteType;
  lut.minFilter = LinearFilter;
  lut.magFilter = LinearFilter;
  lut.wrapS = ClampToEdgeWrapping;
  lut.wrapT = ClampToEdgeWrapping;
  lut.wrapR = ClampToEdgeWrapping;
  lut.unpackAlignment = 1;
  lut.needsUpdate = true;
  const intensity = uniform(1);
  const desaturate = uniform(0);
  const lutNode = texture3D(lut);
  const drain = Fn(([color]: [Node<'vec4'>]) =>
    vec4(mix(color.rgb, vec3(luminance(color.rgb)), desaturate), color.a),
  );

  return {
    id: 'grade',
    stage: 'ldr',
    order: 100,
    tiers: QUALITY_TIERS,
    enabled: true,
    intensity,
    desaturate,
    get params() {
      return params;
    },
    setParams(next) {
      params = next;
      lut.image.data = buildGradeLut(params, size);
      lut.needsUpdate = true;
    },
    build: (input) => drain(lut3D(input, lutNode, size, intensity) as unknown as Node<'vec4'>),
  };
}
