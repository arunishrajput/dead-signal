import { Fn, float, getViewPosition, int, Loop, min, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { Camera, Node, UniformNode } from 'three/webgpu';
import { Matrix4 } from 'three/webgpu';
import type { PostEffect } from './pipeline';

export type MotionBlurParams = {
  /** The share of a frame's camera motion the shutter sees (0.5: a 180° shutter). */
  readonly shutter: number;
  /** Samples along each pixel's motion. */
  readonly samples: number;
  /** A pixel's blur never exceeds this share of the screen's height (teleports, cuts). */
  readonly maxLength: number;
};

export type MotionBlurEffect = PostEffect & {
  readonly params: { readonly shutter: UniformNode<'float', number> };
};

/**
 * Camera motion blur (hdr stage, P8.1b, Ultra, off until the player turns it on): each pixel's
 * position is rebuilt from the scene depth and projected with last frame's view-projection; the
 * difference is how far the camera's motion moved it, and the scene pass's colour is averaged along
 * a shutter's share of that. The camera only, so no velocity MRT (the rain's sprites would write
 * theirs into it) and no extra pass: it reads the scene pass, so it runs first (order 5).
 */
export function createMotionBlurEffect(params: MotionBlurParams): MotionBlurEffect {
  const shutter = uniform(params.shutter);
  const previousViewProjection = uniform(new Matrix4());
  const viewProjection = new Matrix4();
  let camera: Camera | undefined;
  let primed = false;

  return {
    id: 'motionBlur',
    stage: 'hdr',
    order: 5,
    tiers: ['ultra'],
    enabled: false,
    params: { shutter },
    beforeRender() {
      if (!camera) return;
      // Last frame's matrix, then this frame's (the camera moved in `update`; its world matrix
      // is refreshed here because the renderer only does so when it draws).
      camera.updateMatrixWorld();
      if (primed) previousViewProjection.value.copy(viewProjection);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (!primed) previousViewProjection.value.copy(viewProjection);
      primed = true;
    },
    build(input, ctx) {
      if (!ctx.scene || !ctx.camera) return input;
      camera = ctx.camera;
      primed = false;
      const color = ctx.scene.getTextureNode('output');
      const depth = ctx.scene.getTextureNode('depth');
      const projectionInverse = uniform(ctx.camera.projectionMatrixInverse);
      const cameraWorld = uniform(ctx.camera.matrixWorld);
      const samples = params.samples;
      const blur = Fn(() => {
        const screen = uv();
        const view = getViewPosition(screen, depth.sample(screen).r, projectionInverse);
        const world = cameraWorld.mul(vec4(view, 1));
        const clip = previousViewProjection.mul(world);
        const before = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5);
        const motion = screen.sub(before).mul(shutter).toVar();
        const length = motion.length();
        const capped = motion.mul(min(length, params.maxLength).div(length.max(1e-6)));
        const sum = vec4(0).toVar();
        Loop({ start: int(0), end: int(samples), type: 'int', condition: '<' }, ({ i }) => {
          const t = float(i)
            .div(samples - 1)
            .sub(0.5);
          sum.addAssign(color.sample(screen.sub(capped.mul(t))));
        });
        return sum.div(samples);
      });
      return blur() as Node<'vec4'>;
    },
  };
}
