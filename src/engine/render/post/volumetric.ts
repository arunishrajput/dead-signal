/**
 * Volumetric light (ARCHITECTURE §9.2, P7.3): light scattered toward the eye by the fog from spot
 * lights (the torch, the lamps), raymarched at a reduced resolution and added in the hdr stage.
 * For each light the view ray is clipped to the light's range sphere and the scene depth, then
 * sampled `steps` times (jittered per pixel): spot cone × inverse square (three's range window) ×
 * a Henyey–Greenstein phase × the medium's density at the sample (a base plus a ground layer) ×
 * the haze's transmittance back to the eye. No shadows: the march stops at the first surface, which
 * covers the torch (it sits at the eye) and leaves lamps' cones unoccluded. Samples are placed
 * equiangularly about each light, so the inverse square is exact and the few samples go where the
 * light is (uniform steps missed a lamp's bright core). With no steps (Low) a few samples run
 * inline at full resolution: no render target.
 * The game registers light sources (`register(object)`: a SpotLight or a group of them, e.g. the
 * light pool) and sets the medium; the visible lit ones are packed into uniform arrays once a
 * frame, those that light the haze first (a SpotLight with `userData.haze === false` lights only
 * the particles that read the packed lights: P10.5b's interior lamps seen from outside). The camera's matrices are uniforms of their own: inside the render-to-texture quad,
 * three's camera nodes would be the quad's camera.
 */
import {
  atan,
  clamp,
  dot,
  exp,
  Fn,
  float,
  getViewPosition,
  If,
  int,
  interleavedGradientNoise,
  Loop,
  max,
  min,
  mix,
  pow,
  round,
  rtt,
  saturate,
  screenCoordinate,
  screenSize,
  smoothstep,
  sqrt,
  tan,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, Object3D, UniformNode } from 'three/webgpu';
import { SpotLight, Vector3, Vector4 } from 'three/webgpu';
import type { PostEffect } from './pipeline';

export type VolumetricSettings = {
  /** Most lights packed in a frame (the torch and the largest lamp pool). */
  readonly maxLights: number;
  /** The march stops this far from the eye, m. */
  readonly maxDistanceM: number;
  /** Henyey–Greenstein g: 0 even, toward 1 forward scattering (glare looking into a lamp). */
  readonly anisotropy: number;
  /** A multiplier on everything scattered. */
  readonly intensity: number;
  /** Nearer than this to a light, the inverse square stops growing (no blob at the torch), m. */
  readonly nearM: number;
  /** Samples per light when the tier has no volumetric steps (Low: inline, full resolution). */
  readonly inlineSamples: number;
};

/** What the light scatters in: set by the game from the weather and the fog. Per metre. */
export type VolumetricMedium = {
  /** Scattering everywhere (haze, rain). */
  readonly density: UniformNode<'float', number>;
  /** A ground layer: its density at `baseY`, falling off over `layerHeightM`. */
  readonly layer: UniformNode<'float', number>;
  readonly layerHeightM: UniformNode<'float', number>;
  readonly baseY: UniformNode<'float', number>;
  /** The haze's exponential² density, dimming light scattered far from the eye. */
  readonly haze: UniformNode<'float', number>;
};

export type VolumetricSource = {
  /** The cone the volume sees, × the light's (a torch's spill is wider than its beam). */
  readonly coneScale?: number;
  /** × the light's own intensity. */
  readonly intensity?: number;
  /**
   * The share of the tier's samples it gets (P8.7, default 1): a lamp's wide, soft cone needs fewer
   * than the torch's sharp beam at the eye.
   */
  readonly samples?: number;
};

/** The packed lights as shader inputs, for anything else they light (rain, P7.4). */
export type VolumetricLightNodes = {
  readonly count: UniformNode<'int', number>;
  /** Per light: position and range; direction and cos(outer); colour × intensity and cos(inner). */
  element(i: Node<'int'>): {
    readonly posRange: Node<'vec4'>;
    readonly dirCos: Node<'vec4'>;
    readonly colorCos: Node<'vec4'>;
  };
};

export type Volumetrics = {
  readonly effect: PostEffect;
  /** The lights packed this frame: the volume scatters the first `hazed`, particles read all. */
  readonly lights: VolumetricLightNodes;
  readonly medium: VolumetricMedium;
  /** Live tuning (debug). */
  readonly params: {
    readonly anisotropy: UniformNode<'float', number>;
    readonly intensity: UniformNode<'float', number>;
  };
  /** Adds a SpotLight, or a group whose SpotLight children count (a light pool). */
  register(object: Object3D, source?: VolumetricSource): () => void;
  /** Lights packed for the last frame. */
  readonly packed: number;
  /** Of those, the ones lighting the haze (packed first). */
  readonly hazed: number;
};

/** Whether a SpotLight lights the haze (`userData.haze`, default true; set by the light pool). */
export const lightsHaze = (light: SpotLight): boolean => light.userData.haze !== false;

type Entry = {
  readonly object: Object3D;
  readonly coneScale: number;
  readonly intensity: number;
  readonly samples: number;
};

const _pos = new Vector3();
const _target = new Vector3();

/**
 * The volumetric light effect (hdr stage, after the fog is in the scene colour). Its tiers and
 * resolution follow `QualitySettings.volumetricFog` (steps 0: off).
 */
export function createVolumetrics(settings: VolumetricSettings): Volumetrics {
  const n = settings.maxLights;
  const posRange = Array.from({ length: n }, () => new Vector4());
  const dirCos = Array.from({ length: n }, () => new Vector4());
  const colorCos = Array.from({ length: n }, () => new Vector4());
  const lightPos = uniformArray(posRange, 'vec4');
  const lightDir = uniformArray(dirCos, 'vec4');
  const lightColor = uniformArray(colorCos, 'vec4');
  const shares = Array.from({ length: n }, () => 1);
  const lightShare = uniformArray(shares, 'float');
  const entries: Entry[] = [];
  let packed = 0;
  let hazed = 0;

  const writeLight = (light: SpotLight, entry: Entry, haze: boolean): void => {
    if (packed >= n || !light.visible || light.intensity <= 0 || lightsHaze(light) !== haze) return;
    light.updateWorldMatrix(true, false);
    light.target.updateWorldMatrix(true, false);
    _pos.setFromMatrixPosition(light.matrixWorld);
    _target.setFromMatrixPosition(light.target.matrixWorld).sub(_pos).normalize();
    const angle = Math.min(Math.PI / 2, light.angle * entry.coneScale);
    const range = light.distance > 0 ? light.distance : settings.maxDistanceM;
    (posRange[packed] as Vector4).set(_pos.x, _pos.y, _pos.z, range);
    (dirCos[packed] as Vector4).set(_target.x, _target.y, _target.z, Math.cos(angle));
    const k = light.intensity * entry.intensity;
    (colorCos[packed] as Vector4).set(
      light.color.r * k,
      light.color.g * k,
      light.color.b * k,
      Math.cos(angle * (1 - light.penumbra)),
    );
    shares[packed] = entry.samples;
    packed++;
  };
  const count = uniform(0, 'int');
  const hazeCount = uniform(0, 'int');
  const packPass = (haze: boolean): void => {
    for (const entry of entries) {
      const { object } = entry;
      if (!object.visible || !object.parent) continue;
      if (object instanceof SpotLight) writeLight(object, entry, haze);
      else
        for (const child of object.children)
          if (child instanceof SpotLight) writeLight(child, entry, haze);
    }
  };
  // Once a frame before the pipeline draws (`PostEffect.beforeRender`): the haze's lights first.
  const pack = (): void => {
    packed = 0;
    packPass(true);
    hazed = packed;
    packPass(false);
    count.value = packed;
    hazeCount.value = hazed;
  };

  const medium: VolumetricMedium = {
    density: uniform(0),
    layer: uniform(0),
    layerHeightM: uniform(20),
    baseY: uniform(0),
    haze: uniform(0),
  };
  const g = uniform(settings.anisotropy);
  const intensity = uniform(settings.intensity);
  const nearSq = settings.nearM * settings.nearM;
  const disposables: { dispose(): void }[] = [];

  const effect: PostEffect = {
    id: 'volumetric',
    stage: 'hdr',
    order: 20,
    tiers: ['low', 'medium', 'high', 'ultra'],
    enabled: true,
    beforeRender: pack,
    build(input, ctx) {
      const { steps, resolution } = ctx.quality.volumetricFog;
      if (!ctx.scene || !ctx.camera) return input;
      // No steps (Low): a few samples inline at full resolution, no render target.
      const samples = steps > 0 ? steps : settings.inlineSamples;
      const camera = ctx.camera;
      // References to the camera's own matrices: current whenever the quad draws.
      const projectionInverse = uniform(camera.projectionMatrixInverse);
      const cameraWorld = uniform(camera.matrixWorld);
      const depth = ctx.scene.getTextureNode('depth');
      const g2 = g.mul(g);
      /** Spot cone × phase × medium × haze transmittance at `p`, `t` along the ray. */
      const pointTerms = (
        p: Node<'vec3'>,
        t: Node<'float'>,
        rd: Node<'vec3'>,
        light: Node<'vec4'>,
        dir: Node<'vec4'>,
        color: Node<'vec4'>,
      ) => {
        const toLight = light.xyz.sub(p);
        const l = toLight.div(sqrt(max(dot(toLight, toLight), 1e-6)));
        const cone = smoothstep(dir.w, color.w, dot(l.negate(), dir.xyz));
        // Henyey–Greenstein, scattering angle between the light's travel (−l) and the way to
        // the eye (−rd).
        const phase = g2
          .oneMinus()
          .div(pow(g2.add(1).sub(g.mul(2).mul(dot(l, rd))), 1.5).mul(4 * Math.PI));
        const sigma = medium.density.add(
          medium.layer.mul(exp(min(p.y.sub(medium.baseY).negate().div(medium.layerHeightM), 20))),
        );
        const h = medium.haze.mul(t);
        return cone
          .mul(phase)
          .mul(sigma)
          .mul(exp(h.mul(h).negate()));
      };
      const scatter = Fn(() => {
        const screen = uv();
        const view = getViewPosition(screen, depth.sample(screen).r, projectionInverse);
        const world = cameraWorld.mul(vec4(view, 1)).xyz;
        const eye = cameraWorld.mul(vec4(0, 0, 0, 1)).xyz.toVar();
        const toPixel = world.sub(eye);
        const dist = toPixel.length().toVar();
        const rd = toPixel.div(max(dist, 1e-4)).toVar();
        const tMax = min(dist, settings.maxDistanceM).toVar();
        const jitter = interleavedGradientNoise(screenCoordinate.xy).toVar();
        const sum = vec3(0).toVar();
        // Only the lights packed for the haze (the first `hazeCount`).
        Loop({ start: int(0), end: hazeCount, type: 'int', condition: '<' }, ({ i }) => {
          // Copied out here: TSL names every loop's index `i`, so inside the sample loop an
          // `element(i)` would read the lights by sample number.
          const pr = (lightPos.element(i) as unknown as Node<'vec4'>).toVar();
          const dc = (lightDir.element(i) as unknown as Node<'vec4'>).toVar();
          const cc = (lightColor.element(i) as unknown as Node<'vec4'>).toVar();
          // This light's samples (P8.7: lamps take a share of the torch's), at least 2.
          const share = lightShare.element(i) as unknown as Node<'float'>;
          const n = max(round(float(samples).mul(share)), 2).toVar();
          const range = pr.w;
          // The ray's stretch inside the light's range sphere, before the first surface.
          const oc = eye.sub(pr.xyz).toVar();
          const b = dot(oc, rd).toVar();
          const disc = b
            .mul(b)
            .sub(dot(oc, oc).sub(range.mul(range)))
            .toVar();
          If(disc.greaterThan(0), () => {
            const s = sqrt(disc);
            const t0 = max(b.negate().sub(s), 0).toVar();
            const t1 = min(b.negate().add(s), tMax).toVar();
            If(t1.greaterThan(t0), () => {
              // Equiangular samples (Kulla & Fajardo 2012): t = s0 + h·tan θ with θ even
              // between the stretch's ends, so the inverse square integrates exactly
              // ((θ1 − θ0) / h) and the samples average the rest: the cone, phase and medium.
              const s0 = b.negate();
              const hh = sqrt(max(dot(oc, oc).sub(b.mul(b)), nearSq)).toVar();
              const a0 = atan(t0.sub(s0).div(hh)).toVar();
              const a1 = atan(t1.sub(s0).div(hh)).toVar();
              const light = float(0).toVar();
              Loop({ start: int(0), end: int(n), type: 'int', condition: '<' }, ({ i }) => {
                const angle = mix(a0, a1, float(i).add(jitter).div(n));
                const t = clamp(s0.add(hh.mul(tan(angle))), t0, t1);
                const p = eye.add(rd.mul(t));
                const toLight = pr.xyz.sub(p);
                const d2 = dot(toLight, toLight);
                const fade = pow(saturate(float(1).sub(pow(d2.div(range.mul(range)), 2))), 2);
                light.addAssign(pointTerms(p, t, rd, pr, dc, cc).mul(fade));
              });
              sum.addAssign(cc.xyz.mul(light.mul(a1.sub(a0).div(hh.mul(n)))));
            });
          });
        });
        return vec4(sum.mul(intensity), 1);
      });
      if (steps <= 0) return vec4(input.rgb.add(scatter().rgb), input.a);
      const scattered = rtt(scatter(), null, null, { resolutionScale: resolution });
      if (scattered.renderTarget) disposables.push(scattered.renderTarget);
      // A small blur over the reduced-resolution texels hides the jitter.
      const texel = vec2(1).div(screenSize.mul(resolution));
      const o = texel.mul(0.75);
      const blurred = scattered
        .sample(uv().add(vec2(o.x, o.y)))
        .add(scattered.sample(uv().add(vec2(o.x.negate(), o.y))))
        .add(scattered.sample(uv().add(vec2(o.x, o.y.negate()))))
        .add(scattered.sample(uv().sub(o)))
        .mul(0.25);
      return vec4(input.rgb.add(blurred.rgb), input.a);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      disposables.length = 0;
    },
  };

  return {
    effect,
    medium,
    params: { anisotropy: g, intensity },
    lights: {
      count,
      element: (i) => ({
        posRange: lightPos.element(i) as unknown as Node<'vec4'>,
        dirCos: lightDir.element(i) as unknown as Node<'vec4'>,
        colorCos: lightColor.element(i) as unknown as Node<'vec4'>,
      }),
    },
    register(object, source) {
      const entry: Entry = {
        object,
        coneScale: source?.coneScale ?? 1,
        intensity: source?.intensity ?? 1,
        samples: source?.samples ?? 1,
      };
      entries.push(entry);
      return () => {
        const i = entries.indexOf(entry);
        if (i >= 0) entries.splice(i, 1);
      };
    },
    get packed() {
      return packed;
    },
    get hazed() {
      return hazed;
    },
  };
}
