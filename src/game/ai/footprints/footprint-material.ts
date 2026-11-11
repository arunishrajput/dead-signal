import type { FootCapsule, FootCircle, FootprintsTuning } from '@content/tuning/footprints';
import { perturbNormal } from '@engine/render/tsl/normal-frame';
import { rgb } from '@engine/render/tsl/weathering';
import {
  abs,
  attribute,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dot,
  Fn,
  float,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { FrontSide, MeshStandardNodeMaterial } from 'three/webgpu';

/**
 * The prints' material (P13.8; ARCHITECTURE §9.1, TSL only). Shader instancing like the scatter
 * (ADR-0014): each instance is a quad laid on the ground by `printA` (centre x, y, z; the toes'
 * yaw), `printB` (the ground's normal; +1 her left foot, −1 her right, drawn mirrored) and
 * `printC` (laid at, s; strength 0–1; a random seed). The fragment draws a bare foot procedurally
 * in the quad's UV (a signed distance field in foot lengths: heel, the outer arch, the ball, five
 * toes), pressed in: dark and wet inside (alpha over the ground, glossy under the torch), a faint
 * ridge of pushed-up ground round it, the walls' slope given to the lighting by a normal from the
 * field's gradient. It fades with its age on the GPU (`footprintFade`'s ramps), so the CPU writes
 * an instance only when the trail changes.
 */
export type FootprintMaterial = {
  readonly material: MeshStandardNodeMaterial;
  /** The prints' clock (sim seconds), set every frame. */
  readonly nowS: UniformNode<'float', number>;
};

/** UV step for the gradient's finite differences. */
const GRADIENT_STEP = 0.004;
/** How much the rim lifts against the print's depth (0–1 of the depth). */
const RIM_HEIGHT = 0.35;

const circle = (p: Node<'vec2'>, [x, y, r]: FootCircle): Node<'float'> =>
  length(p.sub(vec2(x, y))).sub(r);

const capsule = (p: Node<'vec2'>, [ax, ay, bx, by, r]: FootCapsule): Node<'float'> => {
  const pa = p.sub(vec2(ax, ay));
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp(dot(pa, vec2(bax, bay)).div(bax * bax + bay * bay), 0, 1);
  return length(pa.sub(vec2(bax, bay).mul(h))).sub(r);
};

/** Polynomial smooth minimum (Quilez): a union of distance fields with a fillet of size `k`. */
const smin = (a: Node<'float'>, b: Node<'float'>, k: number): Node<'float'> => {
  const h = max(float(k).sub(abs(a.sub(b))), 0).div(k);
  return min(a, b).sub(h.mul(h).mul(k * 0.25));
};

export function createFootprintMaterial(tuning: FootprintsTuning): FootprintMaterial {
  const look = tuning.look;
  const shape = tuning.shape;
  const fade = tuning.fade;
  const nowS = uniform(0);
  const printA = attribute('printA', 'vec4');
  const printB = attribute('printB', 'vec4');
  const printC = attribute('printC', 'vec4');
  const widthM = look.quadWidth * look.footM;
  const lengthM = look.quadLength * look.footM;

  /** (depth 0–1, rim 0–1) of the print at `p` (foot lengths, the left foot's frame). */
  const footField = Fn(([p, wobble]: [Node<'vec2'>, Node<'float'>]) => {
    const sole = smin(
      smin(circle(p, shape.heel), capsule(p, shape.arch), look.blend),
      capsule(p, shape.ball),
      look.blend,
    ).add(wobble);
    let toes: Node<'float'> = float(1e3);
    for (const toe of shape.toes) toes = min(toes, circle(p, toe));
    toes = toes.add(wobble);
    const soft = look.edgeSoftness;
    const inSole = float(1).sub(smoothstep(-soft, soft, sole));
    const inToes = float(1)
      .sub(smoothstep(-soft, soft, toes))
      .mul(look.toeDepth);
    const edge = min(sole, toes);
    const half = look.rimWidth * 0.5;
    const rim = smoothstep(0, half, edge).mul(float(1).sub(smoothstep(half, look.rimWidth, edge)));
    return vec2(max(inSole, inToes), rim);
  });

  const material = new MeshStandardNodeMaterial();
  material.name = 'footprints';
  material.transparent = true;
  material.depthWrite = false;
  material.side = FrontSide;
  // On the ground's own plane: pulled toward the camera in depth, never lifted visibly.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = look.polygonOffsetUnits;

  // The quad (x across, z along: local −z is the toes' way) laid on the ground's slope.
  material.positionNode = Fn(() => {
    const yaw = printA.w;
    const n = printB.xyz;
    const toe = vec3(sin(yaw).negate(), 0, cos(yaw).negate());
    const along = normalize(toe.sub(n.mul(dot(toe, n))));
    const across = cross(along, n);
    const local = positionGeometry;
    return printA.xyz
      .add(across.mul(local.x.mul(widthM)))
      .add(along.mul(local.z.negate().mul(lengthM)))
      .add(n.mul(look.liftM));
  })();

  const q = uv();
  const toFoot = (at: Node<'vec2'>): Node<'vec2'> =>
    at.sub(0.5).mul(vec2(printB.w.mul(look.quadWidth), look.quadLength));
  const p = toFoot(q);
  const seed = printC.z;
  // A cheap wobble of the outline: no two prints quite the same.
  const wobble = sin(p.x.mul(look.breakupScale).add(seed.mul(6.283)))
    .mul(sin(p.y.mul(look.breakupScale * 0.8).add(seed.mul(17.0))))
    .mul(look.breakup);
  const f0 = footField(p, wobble);
  const fu = footField(toFoot(q.add(vec2(GRADIENT_STEP, 0))), wobble);
  const fv = footField(toFoot(q.add(vec2(0, GRADIENT_STEP))), wobble);
  const height = (f: Node<'vec2'>): Node<'float'> => f.y.mul(RIM_HEIGHT).sub(f.x);
  const h0 = height(f0);
  const slopeU = height(fu)
    .sub(h0)
    .mul(look.depthM / (GRADIENT_STEP * widthM));
  const slopeV = height(fv)
    .sub(h0)
    .mul(look.depthM / (GRADIENT_STEP * lengthM));
  const groundView = cameraViewMatrix.mul(vec4(printB.xyz, 0)).xyz.normalize();
  material.normalNode = perturbNormal(
    groundView,
    normalize(vec3(slopeU.negate(), slopeV.negate(), 1)),
    q,
  );

  const depth = f0.x;
  const rim = f0.y;
  const inside = smoothstep(0, 0.6, depth);
  material.colorNode = mix(rgb(look.rimColor), rgb(look.color), inside);
  material.roughnessNode = mix(float(look.rimRoughness), float(look.roughness), inside);
  material.metalnessNode = float(0);
  // footprintFade: a linear fade in, a hold, a linear fade out.
  const age = nowS.sub(printC.x);
  const fadeIn = fade.inS > 0 ? clamp(age.div(fade.inS), 0, 1) : float(1);
  const fadeOut = clamp(age.sub(fade.inS + fade.holdS).div(Math.max(fade.outS, 1e-3)), 0, 1);
  material.opacityNode = max(depth.mul(look.opacity), rim.mul(look.rimOpacity))
    .mul(fadeIn)
    .mul(float(1).sub(fadeOut))
    .mul(printC.y);
  return { material, nowS };
}
