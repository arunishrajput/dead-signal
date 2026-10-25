/**
 * Triplanar mapping (ARCHITECTURE §9.1): textures projected along the three world axes and blended
 * by the surface normal, for geometry without good UVs (terrain cliffs, rocks, procedural walls).
 *
 * Each projection uses the frame a viewer outside the surface sees, Right × Up = N (three is
 * right-handed): ±x: Right (0,0,∓1), Up +y · ±y: Right +x, Up (0,0,∓1) · ±z: Right (±1,0,0),
 * Up +y. Textures therefore stand upright and unmirrored on every side, and a tangent-space normal
 * (red = Right, green = Up) maps straight into world space.
 */

import {
  abs,
  float,
  normalWorld,
  positionWorld,
  pow,
  select,
  texture,
  transformNormalToView,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';

export type TriplanarOptions = {
  /** World metres per texture tile. */
  readonly scaleM: number | Node<'float'>;
  /** Higher = narrower blends between projections (4–8 reads well on rock). */
  readonly sharpness?: number;
  /**
   * KTX2 stores the top row first and can't be flipped on upload, so its images are sampled with
   * v negated to stand upright (default). Pass `false` for textures uploaded with `flipY`.
   */
  readonly flipV?: boolean;
  readonly position?: Node<'vec3'>;
  readonly normal?: Node<'vec3'>;
};

type Frame = {
  readonly right: Node<'vec3'>;
  readonly up: Node<'vec3'>;
  readonly normal: Node<'vec3'>;
  readonly weight: Node<'float'>;
};

/** The three projection frames and their blend weights (|n|^sharpness, normalized). */
function frames(o: TriplanarOptions): {
  readonly n: Node<'vec3'>;
  readonly f: readonly [Frame, Frame, Frame];
} {
  const n = o.normal ?? normalWorld;
  const raw = pow(abs(n), vec3(o.sharpness ?? 4));
  const w = raw.div(raw.x.add(raw.y).add(raw.z));
  // sign() is 0 on an exact axis-aligned zero; faces need ±1.
  const sx = select(n.x.lessThan(0), float(-1), float(1));
  const sy = select(n.y.lessThan(0), float(-1), float(1));
  const sz = select(n.z.lessThan(0), float(-1), float(1));
  return {
    n,
    f: [
      { right: vec3(0, 0, sx.negate()), up: vec3(0, 1, 0), normal: vec3(sx, 0, 0), weight: w.x },
      { right: vec3(1, 0, 0), up: vec3(0, 0, sy.negate()), normal: vec3(0, sy, 0), weight: w.y },
      { right: vec3(sz, 0, 0), up: vec3(0, 1, 0), normal: vec3(0, 0, sz), weight: w.z },
    ],
  };
}

function projectedUv(p: Node<'vec3'>, frame: Frame, flipV: boolean): Node<'vec2'> {
  const v = p.dot(frame.up);
  return vec2(p.dot(frame.right), flipV ? v.negate() : v);
}

/** The colour of `map` projected three ways and blended. */
export function triplanarColor(map: Texture, o: TriplanarOptions): Node<'vec4'> {
  const p = (o.position ?? positionWorld).div(o.scaleM);
  const flip = o.flipV ?? true;
  const [x, y, z] = frames(o).f;
  return texture(map, projectedUv(p, x, flip))
    .mul(x.weight)
    .add(texture(map, projectedUv(p, y, flip)).mul(y.weight))
    .add(texture(map, projectedUv(p, z, flip)).mul(z.weight));
}

/**
 * A world-space normal from a tangent-space normal map projected three ways, combined with the
 * surface normal by "whiteout" blending (Golus, "Normal Mapping for a Triplanar Shader", 2017):
 * per projection, (t.xy + n_t.xy, t.z · n_t.z) in that projection's frame, then summed by weight.
 */
export function triplanarNormalWorld(normalMap: Texture, o: TriplanarOptions): Node<'vec3'> {
  const p = (o.position ?? positionWorld).div(o.scaleM);
  const flip = o.flipV ?? true;
  const { n, f } = frames(o);
  let sum: Node<'vec3'> | undefined;
  for (const frame of f) {
    const t = texture(normalMap, projectedUv(p, frame, flip))
      .xyz.mul(2)
      .sub(1);
    // The surface normal in this projection's frame; its z is |n| along the axis.
    const bx = t.x.add(n.dot(frame.right));
    const by = t.y.add(n.dot(frame.up));
    const bz = t.z.mul(n.dot(frame.normal));
    const world = frame.right
      .mul(bx)
      .add(frame.up.mul(by))
      .add(frame.normal.mul(bz))
      .mul(frame.weight);
    sum = sum === undefined ? world : sum.add(world);
  }
  // `frames` always yields three projections.
  return (sum ?? n).normalize();
}

/** {@link triplanarNormalWorld} in view space, ready for `material.normalNode`. */
export function triplanarNormal(normalMap: Texture, o: TriplanarOptions): Node<'vec3'> {
  return transformNormalToView(triplanarNormalWorld(normalMap, o));
}
