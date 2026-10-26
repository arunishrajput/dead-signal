/**
 * The sky (ARCHITECTURE §9.4, P6.2): day, dusk and night in two parts.
 * - **The sky view** (`createSkyView`): everything smooth — the Preetham analytic daylight model
 *   (ported from three's `SkyMesh`, r186, MIT; its per-vertex terms depend only on the sun, so
 *   `preethamCoefficients` computes them on the CPU), the night/twilight gradient (skyglow), the
 *   glow under the set sun, and one cloud layer from the shared noise texture — rendered each
 *   frame into a small RGBA16F texture (azimuth × elevation, rows packed toward the horizon),
 *   with the clouds' opacity in alpha. 131k pixels instead of every sky pixel on screen; the
 *   environment map (P6.4) is made from it too.
 * - **The sky mesh** (`createSkyMesh`): a box around the camera on the far plane that samples the
 *   sky view and adds what must stay sharp: stars that turn about the celestial pole, the moon
 *   disc lit from the sun's real direction (so the phase and the terminator's tilt come out
 *   right) with its halo, and the sun disc. Clouds hide them.
 * Colours and intensities come from the game (time-of-day tables) through uniforms; nothing here
 * rebuilds per frame.
 */
import {
  abs,
  acos,
  asin,
  atan,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dot,
  exp,
  Fn,
  float,
  floor,
  fract,
  fwidth,
  If,
  length,
  log2,
  max,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  pow,
  screenUV,
  sign,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, NodeBuilder, Renderer, Texture, UniformNode } from 'three/webgpu';
import {
  BackSide,
  BoxGeometry,
  ClampToEdgeWrapping,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NodeMaterial,
  QuadMesh,
  RenderTarget,
  RepeatWrapping,
  TempNode,
  Vector2,
  Vector3,
} from 'three/webgpu';
import type { FogUniforms } from './fog';
import { skyFogFactorNode } from './fog';
import { noiseTex } from './noise-texture';

/** Preetham's atmosphere parameters (three's `SkyMesh` defaults: 2, 1, 0.005). */
export type PreethamParams = {
  readonly turbidity: number;
  readonly rayleigh: number;
  readonly mieCoefficient: number;
};

/** Colours are linear RGB with the intensity folded in (vec3, not `Color`: no conversion). */
export type SkyUniforms = {
  /** Unit vector toward the sun / the moon (world). */
  readonly sunDirection: UniformNode<'vec3', Vector3>;
  readonly moonDirection: UniformNode<'vec3', Vector3>;
  /** Preetham terms from {@link preethamCoefficients}. */
  readonly sunE: UniformNode<'float', number>;
  readonly betaR: UniformNode<'vec3', Vector3>;
  readonly betaM: UniformNode<'vec3', Vector3>;
  readonly mieDirectionalG: UniformNode<'float', number>;
  /** Scales the Preetham sky (0 at night). */
  readonly dayIntensity: UniformNode<'float', number>;
  /** The sun disc's radiance (0 hides it, e.g. when baking an environment map). */
  readonly sunDisc: UniformNode<'vec3', Vector3>;
  /** Night gradient. */
  readonly zenith: UniformNode<'vec3', Vector3>;
  readonly horizon: UniformNode<'vec3', Vector3>;
  /** The glow on the horizon toward the sun around sunset. */
  readonly twilightGlow: UniformNode<'vec3', Vector3>;
  /** Star brightness (0 hides them) and the rotation from world to star space. */
  readonly stars: UniformNode<'float', number>;
  readonly starRotation: UniformNode<'mat3', Matrix3>;
  /** Moon disc radiance (0 hides it) and its halo. */
  readonly moonColor: UniformNode<'vec3', Vector3>;
  readonly moonHalo: UniformNode<'vec3', Vector3>;
  /** 0 clear … 1 overcast. */
  readonly cloudCover: UniformNode<'float', number>;
  /** Where the cloud field has drifted to (m on the cloud plane). */
  readonly cloudOffset: UniformNode<'vec2', Vector2>;
  /** The light on the clouds: its direction, colour (lit side) and the ambient (shadow side). */
  readonly cloudLightDirection: UniformNode<'vec3', Vector3>;
  readonly cloudLight: UniformNode<'vec3', Vector3>;
  readonly cloudAmbient: UniformNode<'vec3', Vector3>;
  /**
   * Lightning (P7.6): the flash's light (linear RGB × brightness; 0 none) and the unit vector
   * toward the cloud over the strike, which glows brightest.
   */
  readonly flash: UniformNode<'vec3', Vector3>;
  readonly flashDirection: UniformNode<'vec3', Vector3>;
  /** Seconds, for twinkling. */
  readonly time: UniformNode<'float', number>;
};

export type SkyOptions = {
  /** Moon disc radius, degrees (the real one is 0.26; games draw it bigger). */
  readonly moonRadiusDeg: number;
  /** Fraction of star cells holding a star, and the star grid's cells per unit of direction. */
  readonly starDensity: number;
  readonly starGrid: number;
  /** Size of the cloud features on the cloud plane, m. */
  readonly cloudScaleM: number;
};

/** three `SkyMesh` constants (Preetham 1999). */
const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const CUTOFF_ANGLE = 1.6110731556870734;
const STEEPNESS = 1.5;
const EE = 1000;
const RAYLEIGH_ZENITH_M = 8.4e3;
const MIE_ZENITH_M = 1.25e3;

/** Preetham's relative optical air mass toward a direction with this y (clamped at the horizon). */
function airMass(y: number): number {
  const z = Math.acos(Math.max(0, y));
  return 1 / (Math.cos(z) + 0.15 * (93.885 - (z * 180) / Math.PI) ** -1.253);
}

/**
 * The per-frame Preetham terms for a sun direction (three `SkyMesh`'s vertex stage): the sun's
 * intensity with the earth-shadow cut-off just below the horizon, the Rayleigh and Mie extinction
 * coefficients, and the sun disc's radiance seen through the air (×`disc`, 0 to hide it).
 */
export function preethamCoefficients(
  sunY: number,
  p: PreethamParams,
  disc: number,
  out: {
    sunE: number;
    readonly betaR: Vector3;
    readonly betaM: Vector3;
    readonly sunDisc: Vector3;
  },
): void {
  const zenith = Math.acos(Math.max(-1, Math.min(1, sunY)));
  out.sunE = EE * Math.max(0, 1 - Math.exp(-(CUTOFF_ANGLE - zenith) / STEEPNESS));
  const r = p.rayleigh;
  out.betaR.set(
    (TOTAL_RAYLEIGH[0] as number) * r,
    (TOTAL_RAYLEIGH[1] as number) * r,
    (TOTAL_RAYLEIGH[2] as number) * r,
  );
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: Preetham's 0.434, not log10(e)
  const mie = 0.434 * (0.2 * p.turbidity * 10e-18) * p.mieCoefficient;
  out.betaM.set(
    (MIE_CONST[0] as number) * mie,
    (MIE_CONST[1] as number) * mie,
    (MIE_CONST[2] as number) * mie,
  );
  // The disc: sunE × extinction along the view to it, capped, ×760 (three's SkyMesh).
  const m = airMass(sunY);
  const sR = RAYLEIGH_ZENITH_M * m;
  const sM = MIE_ZENITH_M * m;
  const fex = (i: 0 | 1 | 2): number =>
    Math.exp(-(out.betaR.getComponent(i) * sR + out.betaM.getComponent(i) * sM));
  const k = disc * 760 * (sunY > -0.02 ? 1 : 0);
  out.sunDisc.set(
    Math.min(out.sunE * fex(0), 80) * k,
    Math.min(out.sunE * fex(1), 80) * k,
    Math.min(out.sunE * fex(2), 80) * k,
  );
}

export function createSkyUniforms(): SkyUniforms {
  return {
    sunDirection: uniform(new Vector3(0, 1, 0)),
    moonDirection: uniform(new Vector3(0, -1, 0)),
    sunE: uniform(0),
    betaR: uniform(new Vector3()),
    betaM: uniform(new Vector3()),
    mieDirectionalG: uniform(0.8),
    dayIntensity: uniform(1),
    sunDisc: uniform(new Vector3()),
    zenith: uniform(new Vector3()),
    horizon: uniform(new Vector3()),
    twilightGlow: uniform(new Vector3()),
    stars: uniform(0),
    starRotation: uniform(new Matrix3()),
    moonColor: uniform(new Vector3()),
    moonHalo: uniform(new Vector3()),
    cloudCover: uniform(0.4),
    cloudOffset: uniform(new Vector2()),
    cloudLightDirection: uniform(new Vector3(0, 1, 0)),
    cloudLight: uniform(new Vector3()),
    cloudAmbient: uniform(new Vector3()),
    flash: uniform(new Vector3()),
    flashDirection: uniform(new Vector3(0, 1, 0)),
    time: uniform(0),
  };
}

/** Preetham radiance toward `dir` (three `SkyMesh`'s fragment stage without clouds or disc), ×0.04. */
function preetham(dir: Node<'vec3'>, u: SkyUniforms): Node<'vec3'> {
  const pi = Math.PI;
  const sunDir = u.sunDirection;
  // Optical length; the zenith angle is cut at 90° to avoid the singularity.
  const zenithAngle = acos(max(0, dir.y));
  const inverse = float(1).div(
    cos(zenithAngle).add(
      float(0.15).mul(pow(float(93.885).sub(zenithAngle.mul(180 / pi)), float(-1.253))),
    ),
  );
  const fex = exp(
    u.betaR
      .mul(inverse.mul(RAYLEIGH_ZENITH_M))
      .add(u.betaM.mul(inverse.mul(MIE_ZENITH_M)))
      .negate(),
  ).toVar();
  const cosTheta = dot(dir, sunDir).toVar();
  const rPhase = float(3 / (16 * pi)).mul(pow(cosTheta.mul(0.5).add(0.5), float(2)).add(1));
  const g = u.mieDirectionalG;
  const g2 = g.mul(g);
  const mPhase = float(1 / (4 * pi))
    .mul(float(1).sub(g2))
    .div(pow(float(1).sub(g.mul(2).mul(cosTheta)).add(g2), float(1.5)));
  const ratio = u.betaR.mul(rPhase).add(u.betaM.mul(mPhase)).div(u.betaR.add(u.betaM)).toVar();
  const lin = pow(u.sunE.mul(ratio).mul(float(1).sub(fex)), vec3(1.5)).mul(
    mix(
      vec3(1),
      pow(u.sunE.mul(ratio).mul(fex), vec3(0.5)),
      clamp(pow(float(1).sub(sunDir.y), float(5)), 0, 1),
    ),
  );
  return lin
    .add(fex.mul(0.1))
    .mul(0.04)
    .add(vec3(0, 0.0003, 0.00075));
}

const HALF_PI = Math.PI / 2;

/**
 * Where a direction lands in the sky view: u = azimuth, v from the zenith (0) through the
 * horizon (½) to the nadir (1), rows packed toward the horizon (v ∝ √elevation) where the clouds'
 * projection squeezes most detail.
 */
export function skyViewUv(dir: Node<'vec3'>): Node<'vec2'> {
  const azimuth = atan(dir.x, dir.z)
    .div(Math.PI * 2)
    .add(0.5);
  const elevation = asin(clamp(dir.y, -1, 1));
  const t = sign(elevation).mul(sqrt(abs(elevation).div(HALF_PI)));
  return vec2(azimuth, t.mul(-0.5).add(0.5));
}

/** The inverse of {@link skyViewUv}. */
function skyViewDirection(uv: Node<'vec2'>): Node<'vec3'> {
  const t = float(0.5).sub(uv.y).mul(2);
  const elevation = sign(t).mul(t.mul(t)).mul(HALF_PI);
  const azimuth = uv.x.sub(0.5).mul(Math.PI * 2);
  const c = cos(elevation);
  return vec3(c.mul(sin(azimuth)), sin(elevation), c.mul(cos(azimuth)));
}

/** The smooth sky toward `dir`: rgb, and the clouds' opacity in alpha. */
function skyBaseNode(dir: Node<'vec3'>, u: SkyUniforms, o: SkyOptions): Node<'vec4'> {
  return Fn(() => {
    const up = max(dir.y, 0).toVar();
    // Night/twilight gradient, flattened toward the horizon; below it, the horizon colour.
    const gradient = mix(u.horizon, u.zenith, pow(up, float(0.45)));
    // The glow under the set sun: toward its azimuth, hugging the horizon.
    const sunFlat = normalize(vec3(u.sunDirection.x, 0, u.sunDirection.z).add(vec3(0, 1e-4, 0)));
    const dirFlat = normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 1e-4, 0)));
    const toward = max(dot(dirFlat, sunFlat), 0);
    const glow = u.twilightGlow.mul(pow(toward, float(3)).mul(exp(up.mul(-7))));
    const color = gradient.add(glow).toVar();
    // A uniform branch: every pixel agrees, so nights skip Preetham entirely.
    If(u.dayIntensity.greaterThan(0), () => {
      color.addAssign(preetham(dir, u).mul(u.dayIntensity));
    });
    // Clouds on a plane: the denominator keeps the projection finite at the horizon.
    const plane = dir.xz.div(up.add(0.12)).mul(1000).add(u.cloudOffset);
    const n = noiseTex(plane, o.cloudScaleM)
      .x.mul(0.55)
      .add(noiseTex(plane, o.cloudScaleM * 0.36, 1).y.mul(0.3))
      .add(noiseTex(plane, o.cloudScaleM * 0.13, 2).z.mul(0.15))
      .toVar();
    const threshold = mix(float(0.8), float(0.2), u.cloudCover);
    const horizonFade = smoothstep(0.0, 0.12, dir.y);
    const alpha = smoothstep(threshold, threshold.add(0.12), n).mul(horizonFade).toVar();
    const thickness = clamp(n.sub(threshold).mul(4), 0, 1);
    const towardLight = max(dot(dir, u.cloudLightDirection), 0);
    // Thin edges facing the light glow (silver lining); thick cores sit in their own shade.
    const silver = pow(towardLight, float(6))
      .mul(float(1).sub(thickness))
      .mul(2)
      .add(float(0.35).add(float(0.65).mul(float(1).sub(thickness))));
    // Lightning lights the deck from inside, brightest over the strike; the air glows a little.
    const towardFlash = max(dot(dir, u.flashDirection), 0);
    const flashLight = u.flash.mul(pow(towardFlash, float(4)).mul(1.5).add(0.25));
    color.addAssign(flashLight.mul(0.25));
    const cloudColor = u.cloudAmbient
      .add(u.cloudLight.mul(silver))
      .add(flashLight.mul(float(1).sub(thickness.mul(0.4))));
    // Below the horizon the ground would be (the terrain hides it on screen, but the environment
    // reads it): darken toward a quarter of the sky's colour.
    const ground = mix(float(1), float(0.25), smoothstep(0, -0.15, dir.y));
    return vec4(mix(color, cloudColor, alpha).mul(ground), alpha);
  })();
}

/** Dave Hoskins' sine-free hash: three values in [0, 1) for a cell (exact on every GPU). */
function hash33(p: Node<'vec3'>): Node<'vec3'> {
  const q0 = fract(p.mul(vec3(0.1031, 0.103, 0.0973)));
  const q = q0.add(dot(q0, q0.yxz.add(33.33))).toVar();
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
}

/**
 * One layer of stars toward `dir` (in star space, unit length): a star in some cells of a 3D
 * grid. `px` is the angular size of a pixel, so stars stay ~1.5 px wide at any resolution.
 */
function starLayer(
  dir: Node<'vec3'>,
  px: Node<'float'>,
  grid: number,
  density: number,
  seed: number,
): Node<'vec3'> {
  const cell = floor(dir.mul(grid));
  const h = hash33(cell.add(seed * 17.31)).toVar();
  // A second set of values from the first (a second hash would cost as much again).
  const h2 = fract(h.zxy.mul(7.31).add(0.37));
  // Kept off the cell's edges, so a star is rarely cut by the cell boundary.
  const star = normalize(cell.add(h.mul(0.5).add(0.25)));
  const dist = length(dir.sub(star));
  const core = exp(dist.div(px.mul(0.45)).pow(2).negate());
  const exists = float(1).sub(smoothstep(density * 0.9, density, h2.x));
  // Few bright stars, many faint ones; colour from blue-white to orange.
  const brightness = pow(h2.y, float(8)).mul(3).add(0.06);
  const tint = mix(vec3(0.75, 0.85, 1), vec3(1, 0.82, 0.62), h2.z);
  return tint.mul(core.mul(exists).mul(brightness));
}

/**
 * The sharp details toward `dir` over the sky view's `base` (rgb, cloud alpha): stars, the moon
 * and its halo, the sun disc. Uniform branches skip stars by day; the moon disc's branch is
 * coherent (only pixels near it). Derivatives are taken outside branches (they need uniform
 * control flow) and the disc's texture uses an explicit mip.
 */
function skyDetailNode(
  dir: Node<'vec3'>,
  base: Node<'vec4'>,
  u: SkyUniforms,
  o: SkyOptions,
): Node<'vec4'> {
  return Fn(() => {
    const alpha = base.a.toVar();
    const behind = float(1).sub(alpha).toVar();
    const color = base.rgb.toVar();
    // Stars, in a frame that turns with the sky (a rotation: still unit length); they fade into
    // the haze near the horizon.
    const starDir = u.starRotation.mul(dir).toVar();
    const px = max(length(fwidth(starDir)), float(1e-5)).toVar();
    If(u.stars.greaterThan(0), () => {
      const stars = starLayer(starDir, px, o.starGrid, o.starDensity, 1).add(
        starLayer(starDir, px, o.starGrid * 2.1, o.starDensity * 0.75, 2).mul(0.4),
      );
      const twinkle = sin(u.time.mul(3.1).add(starDir.x.mul(400)).add(starDir.z.mul(310)))
        .mul(0.25)
        .add(0.85);
      color.addAssign(
        stars
          .mul(twinkle)
          .mul(u.stars)
          .mul(smoothstep(0.0, 0.2, dir.y))
          .mul(behind),
      );
    });

    // The moon, hidden below the horizon (where the terrain usually hides it anyway). Its halo:
    // a narrow and a wide lobe; through thin cloud the glow spreads.
    const md = u.moonDirection;
    const cosM = dot(dir, md).toVar();
    const aboveHorizon = smoothstep(-0.01, 0.005, dir.y).toVar();
    const halo = u.moonHalo.mul(
      exp(cosM.sub(1).mul(2000))
        .mul(0.6)
        .add(exp(cosM.sub(1).mul(60)).mul(0.25)),
    );
    color.addAssign(halo.mul(alpha.mul(1.5).add(1)).mul(aboveHorizon));
    // The disc: a sphere lit by the sun, so the phase falls out of the geometry.
    const sinR = Math.sin((o.moonRadiusDeg * Math.PI) / 180);
    const offset = dir.sub(md.mul(cosM)).toVar();
    const rho = length(offset).div(sinR).toVar();
    const pxRho = max(fwidth(rho), float(1e-4)).toVar();
    If(cosM.greaterThan(Math.cos((o.moonRadiusDeg * 1.5 * Math.PI) / 180)), () => {
      const inDisc = float(1).sub(smoothstep(float(1).sub(pxRho), float(1), rho));
      const normal = md
        .negate()
        .mul(sqrt(max(float(1).sub(rho.mul(rho)), 0)))
        .add(offset.div(sinR));
      const lit = smoothstep(-0.05, 0.12, dot(normal, u.sunDirection));
      // Maria: darker patches fixed on the disc (in a frame upright on the sky); a trace of
      // earthshine on the dark side.
      const right = normalize(cross(md, vec3(0, 1, 0)).add(vec3(1e-4, 0, 0)));
      const local = vec2(dot(offset, right), dot(offset, cross(right, md))).div(sinR);
      const maria = noiseTex(local, 0.35, 3, 0).x;
      const albedo = mix(float(0.62), float(1), smoothstep(0.35, 0.6, maria));
      const disc = u.moonColor.mul(inDisc).mul(albedo).mul(lit.add(0.015));
      // Through thin cloud the disc dims.
      color.addAssign(disc.mul(float(1).sub(alpha.mul(0.92))).mul(aboveHorizon));
    });

    // The sun disc (66 arc seconds), behind the clouds.
    const cosS = dot(dir, u.sunDirection);
    const sunDisc = clamp(cosS.sub(0.9999566769464484).mul(50000), 0, 1);
    color.addAssign(u.sunDisc.mul(sunDisc).mul(behind));
    return vec4(color, 1);
  })();
}

export type SkyView = {
  /** The smooth sky (rgb) and cloud opacity (alpha), azimuth × elevation (`skyViewUv`). */
  readonly texture: Texture;
  /** Redraws it (one full-target pass). */
  render(renderer: Renderer): void;
  dispose(): void;
};

/** The sky view: a small render target holding the smooth part of the sky (see the file doc). */
export function createSkyView(
  u: SkyUniforms,
  o: SkyOptions,
  size: { readonly width: number; readonly height: number },
): SkyView {
  const target = new RenderTarget(size.width, size.height, {
    type: HalfFloatType,
    depthBuffer: false,
    // Mipmaps for the environment (blurrier levels for rougher surfaces).
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    wrapS: RepeatWrapping,
    wrapT: ClampToEdgeWrapping,
  });
  target.texture.name = 'sky-view';
  const material = new NodeMaterial();
  material.name = 'sky-view';
  material.depthTest = false;
  material.depthWrite = false;
  // screenUV matches how three samples render-target textures on both backends.
  material.fragmentNode = skyBaseNode(skyViewDirection(screenUV), u, o);
  const quad = new QuadMesh(material);
  return {
    texture: target.texture,
    render(renderer) {
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      quad.render(renderer);
      renderer.setRenderTarget(previous);
    },
    dispose() {
      target.dispose();
      material.dispose();
    },
  };
}

type EnvironmentContext = {
  getUV?: (node: Node, builder: NodeBuilder) => Node<'vec3'>;
  getTextureLevel?: (node: Node) => Node<'float'>;
};

/**
 * The sky view as the scene's environment (`scene.environmentNode`, P6.4): three's
 * `EnvironmentNode` asks for it under a context giving a world direction and a roughness (the
 * reflection for specular, the normal at roughness 1 for diffuse), as it does a PMREM; this
 * answers from the sky view's mipmaps instead. No prefiltering pass, so nothing to refresh: it
 * changes smoothly with the sky every frame. A GGX lobe of roughness r spans about r²·90°, which
 * picks level 7 + 2·log2(r) of the 512-wide view (0.7° a texel); diffuse reads level 7, the
 * upper and lower hemispheres in four azimuth sectors.
 */
class SkyEnvironmentNode extends TempNode<'vec3'> {
  private readonly view: Texture;

  constructor(view: Texture) {
    super('vec3');
    this.view = view;
  }

  override setup(builder: NodeBuilder): Node<'vec3'> {
    const context = builder.context as EnvironmentContext;
    const dir = context.getUV?.(this, builder) ?? normalWorld;
    const roughness = context.getTextureLevel?.(this) ?? float(1);
    const level = clamp(log2(max(roughness, 0.08)).mul(2).add(7), 0, 8);
    return texture(this.view, skyViewUv(normalize(dir))).level(level).rgb;
  }
}

/** The scene's environment from a sky view (see {@link SkyEnvironmentNode}). */
export function skyEnvironmentNode(view: Texture): Node<'vec3'> {
  return new SkyEnvironmentNode(view);
}

/**
 * The sky mesh: a unit box drawn around the camera wherever it is (the view matrix's rotation
 * only), on the far plane, after every other opaque mesh (so covered pixels are never shaded on
 * GPUs without hidden-surface removal). With `fog`, the sky fades into it along each ray as the
 * far terrain does (`skyFogFactorNode`).
 */
export function createSkyMesh(
  u: SkyUniforms,
  o: SkyOptions,
  view: Texture,
  fog?: FogUniforms,
): Mesh {
  const material = new NodeMaterial();
  material.side = BackSide;
  material.depthWrite = false;
  material.fog = false;
  const v = cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz;
  const clip = cameraProjectionMatrix.mul(vec4(v, 1)).toVar();
  // z = w puts it on the far plane (three's SkyMesh does the same).
  material.vertexNode = vec4(clip.x, clip.y, clip.w, clip.w);
  const dir = normalize(positionLocal).toVar();
  // Level 0 explicitly: the azimuth wraps, and an implicit level would pick a blurry mip there.
  const sky = skyDetailNode(dir, texture(view, skyViewUv(dir)).level(float(0)), u, o);
  material.colorNode = fog ? vec4(mix(sky.rgb, fog.color, skyFogFactorNode(fog, dir)), sky.a) : sky;
  material.name = 'sky';
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1_000_000;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
