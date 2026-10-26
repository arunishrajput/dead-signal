import {
  abs,
  Fn,
  floor,
  fract,
  mix,
  rand,
  rtt,
  screenSize,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, TextureNode, UniformNode, Vector3 } from 'three/webgpu';
import { Vector3 as Vec3 } from 'three/webgpu';
import { QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type LensParams = {
  /**
   * Barrel distortion: k in r' = r(1 + k r²), r in screen heights from the centre. Small: a lens,
   * not a fisheye. The picture is scaled so the corners still land on the screen.
   */
  readonly distortion: number;
  /** Chromatic aberration at the corners, in pixels (red out, blue in; none at the centre). */
  readonly chromaticPx: number;
  /** Radio static at full strength (P8.2): what `static` = 1 does. */
  readonly vhs: {
    /** Video lines the picture is broken into (a VHS frame has ~240). */
    readonly lines: number;
    /** Each line slides sideways by up to this share of the width. */
    readonly jitter: number;
    /** A rolling tear band: its height (share of the screen), its speed (screens a second), its slide. */
    readonly tearHeight: number;
    readonly tearSpeed: number;
    readonly tearShift: number;
    /** Red and blue bleed sideways by this many pixels. */
    readonly bleedPx: number;
    /** Snow: white noise added, 0–1. */
    readonly snow: number;
    /** Scanlines: darkening between lines, 0–1. */
    readonly scanlines: number;
  };
};

export type LensEffect = PostEffect & {
  readonly params: {
    readonly distortion: UniformNode<'float', number>;
    /** Pixels of red/blue split at the corners (High+). */
    readonly chromaticPx: UniformNode<'float', number>;
    /** More split on top, written every frame by the fear's pulse (P8.2). */
    readonly fringePx: UniformNode<'float', number>;
    /** Radio static and VHS breakup, 0 none … 1 full (P8.2; every tier). */
    readonly static: UniformNode<'float', number>;
    /** Snow's share of the static (photosensitivity mode lowers it). */
    readonly snow: UniformNode<'float', number>;
    /** A colour multiplier and an added haze, display space (Other Kalaghat's orange, P8.2). */
    readonly tint: UniformNode<'vec3', Vector3>;
    readonly lift: UniformNode<'vec3', Vector3>;
  };
};

/**
 * Lens (ldr stage, P8.1b/P8.2, every tier): everything that resamples the picture, in one pass. The
 * picture so far is drawn to a target, then read back at a coordinate that a slight barrel
 * distortion bends and radio static breaks (lines sliding sideways, a rolling tear), three times:
 * red and blue pushed apart by the chromatic aberration (High+, `QualitySettings.post
 * .chromaticAberration`; the fear pulse widens it) and by the static's colour bleed. Then snow,
 * scanlines and a tint with a haze (Other Kalaghat). The corners of a 16:9 screen are
 * √(0.89² + 0.5²) ≈ 1.02 screen heights out; the scale keeps them on the picture.
 */
export function createLensEffect(params: LensParams): LensEffect {
  const distortion = uniform(params.distortion);
  const chromaticPx = uniform(params.chromaticPx);
  const fringePx = uniform(0);
  const staticAmount = uniform(0);
  const snow = uniform(params.vhs.snow);
  const tint = uniform(new Vec3(1, 1, 1));
  const lift = uniform(new Vec3(0, 0, 0));
  const vhs = params.vhs;
  const built: { dispose(): void }[] = [];

  return {
    id: 'lens',
    stage: 'ldr',
    order: 300,
    tiers: QUALITY_TIERS,
    enabled: true,
    params: { distortion, chromaticPx, fringePx, static: staticAmount, snow, tint, lift },
    build(input, ctx) {
      // Tiers without the aberration keep the static's bleed only.
      const chromatic = ctx.quality.post.chromaticAberration ? 1 : 0;
      // A texture already (SMAA's output, P8.3) is read as it is; anything else is drawn first.
      let picture: TextureNode;
      if ((input as { isTextureNode?: boolean }).isTextureNode) {
        picture = input as unknown as TextureNode;
      } else {
        const drawn = rtt(input);
        if (drawn.renderTarget) built.push(drawn.renderTarget);
        picture = drawn;
      }
      const lens = Fn(() => {
        const screen = uv();
        const aspect = screenSize.x.div(screenSize.y);
        const s = staticAmount;
        // Static: each video line slides sideways (new offsets ~30 times a second, like a
        // tape's field rate), more inside the rolling tear band.
        const line = floor(screen.y.mul(vhs.lines));
        const field = floor(time.mul(30));
        const lineNoise = rand(vec2(line, field)).sub(0.5);
        const band = fract(time.mul(vhs.tearSpeed));
        const inTear = smoothstep(vhs.tearHeight, 0, abs(screen.y.sub(band)));
        const slide = lineNoise
          .mul(vhs.jitter)
          .add(inTear.mul(vhs.tearShift).mul(rand(vec2(field, 7)).sub(0.3)))
          .mul(s);
        // Centred, in screen heights.
        const p = screen.add(vec2(slide, 0)).sub(0.5).mul(vec2(aspect, 1));
        const r2 = p.dot(p);
        // The corner (r² = aspect²/4 + 1/4) maps back onto itself.
        const corner = aspect.mul(aspect).add(1).mul(0.25);
        const scale = distortion.mul(corner).add(1);
        const warped = p.mul(distortion.mul(r2).add(1)).div(scale);
        // The aberration grows with r² to `chromaticPx` at the corner; the bleed is sideways.
        const split = chromaticPx
          .add(fringePx)
          .mul(chromatic)
          .div(screenSize.y)
          .mul(r2.div(corner));
        const dir = warped.div(warped.length().max(1e-4));
        const bleed = vec2(s.mul(vhs.bleedPx).div(screenSize.y), 0);
        const toUv = (q: Node<'vec2'>) => q.div(vec2(aspect, 1)).add(0.5);
        const center = picture.sample(toUv(warped));
        const red = picture.sample(toUv(warped.add(dir.mul(split)).sub(bleed))).r;
        const blue = picture.sample(toUv(warped.sub(dir.mul(split)).add(bleed))).b;
        const color = vec3(red, center.g, blue).toVar();
        // Snow and scanlines.
        const flake = rand(screen.mul(screenSize).add(fract(time).mul(997))).sub(0.5);
        color.addAssign(flake.mul(s).mul(snow));
        const scan = sin(screen.y.mul(vhs.lines).mul(Math.PI)).abs();
        color.mulAssign(mix(1, scan, s.mul(vhs.scanlines)));
        return vec4(color.mul(tint).add(lift), center.a);
      });
      return lens();
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
