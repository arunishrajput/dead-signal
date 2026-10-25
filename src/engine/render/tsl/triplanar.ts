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

type Picked = { readonly frame: Frame; readonly weight: Node<'float'> };

/**
 * Biplanar mapping (Quilez, "Biplanar Mapping", 2020): of the three projections, only the major
 * and median axes are sampled (2 samples instead of 3). Weights are |n| minus the minor axis's
 * |n|, so the projection being dropped has reached weight 0 as the axes swap: no seams.
 */
function biplanarFrames(o: TriplanarOptions): {
  readonly n: Node<'vec3'>;
  readonly picked: readonly [Picked, Picked];
} {
  const { n, f } = frames(o);
  const [fx, fy, fz] = f;
  const ax = abs(n);
  // Axis indices as floats: 0 = x, 1 = y, 2 = z.
  const major = select(
    ax.x.greaterThanEqual(ax.y).and(ax.x.greaterThanEqual(ax.z)),
    float(0),
    select(ax.y.greaterThanEqual(ax.z), float(1), float(2)),
  );
  const minor = select(
    ax.x.lessThan(ax.y).and(ax.x.lessThan(ax.z)),
    float(0),
    select(ax.y.lessThan(ax.z), float(1), float(2)),
  );
  // The median is the axis that is neither (indices sum to 3). Ties make major = minor; the
  // weights below are then 0 and the result falls back to the surface normal / black.
  const median = float(3).sub(major).sub(minor);
  const at = (i: Node<'float'>): Node<'float'> =>
    select(i.lessThan(0.5), ax.x, select(i.lessThan(1.5), ax.y, ax.z));
  const vec = (i: Node<'float'>, pick: (frame: Frame) => Node<'vec3'>): Node<'vec3'> =>
    select(i.lessThan(0.5), pick(fx), select(i.lessThan(1.5), pick(fy), pick(fz)));
  const frameAt = (i: Node<'float'>): Frame => ({
    right: vec(i, (fr) => fr.right),
    up: vec(i, (fr) => fr.up),
    normal: vec(i, (fr) => fr.normal),
    weight: float(0),
  });
  const k = vec3(o.sharpness ?? 4);
  const low = at(minor);
  const w = pow(vec3(at(major).sub(low), at(median).sub(low), 0).max(0), k);
  const total = w.x.add(w.y).max(1e-5);
  return {
    n,
    picked: [
      { frame: frameAt(major), weight: w.x.div(total) },
      { frame: frameAt(median), weight: w.y.div(total) },
    ],
  };
}

/** The colour of `map` projected along the two most relevant axes and blended. */
export function biplanarColor(map: Texture, o: TriplanarOptions): Node<'vec4'> {
  const p = (o.position ?? positionWorld).div(o.scaleM);
  const flip = o.flipV ?? true;
  const [a, b] = biplanarFrames(o).picked;
  return texture(map, projectedUv(p, a.frame, flip))
    .mul(a.weight)
    .add(texture(map, projectedUv(p, b.frame, flip)).mul(b.weight));
}

/** {@link triplanarNormalWorld} with two projections ({@link biplanarColor}'s). */
export function biplanarNormalWorld(normalMap: Texture, o: TriplanarOptions): Node<'vec3'> {
  const p = (o.position ?? positionWorld).div(o.scaleM);
  const flip = o.flipV ?? true;
  const { n, picked } = biplanarFrames(o);
  let sum: Node<'vec3'> = vec3(0);
  for (const { frame, weight } of picked) {
    const t = texture(normalMap, projectedUv(p, frame, flip))
      .xyz.mul(2)
      .sub(1);
    const bx = t.x.add(n.dot(frame.right));
    const by = t.y.add(n.dot(frame.up));
    const bz = t.z.mul(n.dot(frame.normal));
    sum = sum.add(frame.right.mul(bx).add(frame.up.mul(by)).add(frame.normal.mul(bz)).mul(weight));
  }
  return sum.add(n.mul(1e-4)).normalize();
}
