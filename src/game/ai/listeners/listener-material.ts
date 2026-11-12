import type { ListenersTuning } from '@content/tuning/listeners';
import { rgb } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import type { LodUniforms } from '@game/world/instanced-material';
import { lodMask, perInstance, turnY } from '@game/world/instanced-material';
import {
  attribute,
  cameraViewMatrix,
  float,
  fract,
  mix,
  normalGeometry,
  positionGeometry,
  positionView,
  pow,
  select,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { PART } from './listener-mesh';

/**
 * The Listeners' material (P14.6, TSL, shader-instanced as ADR-0014's trees): plain meshes at the
 * origin over an `InstancedBufferGeometry` with, per instance, `instanceA` = (x, y, z, scale) and
 * `instanceB` = (face, head turn, pose, variant). The vertex shader poses the one body
 * (`listener-mesh.ts`): widens it and bends it at the waist by its variant, turns the head about
 * the neck toward its radio, seats it (thighs up about the knees, the body above dropped onto
 * them, feet forward so the hips sit over the root) or lays it on its back (feet toward the
 * facing, the back at `lieM`), then scales, turns and places it. Near-black cloth with a wet film
 * from the weather (the sheen in the torch) and a faint cold rim on the silhouette's edges.
 */

/** Turns a vector about +x by `angle` (+y toward +z for a positive angle). */
function turnX(v: Node<'vec3'>, angle: Node<'float'>): Node<'vec3'> {
  const c = angle.cos();
  const s = angle.sin();
  return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c)));
}

/** True where the float `v` is the whole number `n`. */
const is = (v: Node<'float'>, n: number): Node<'bool'> => v.sub(n).abs().lessThan(0.5);

/** How far the waist bends forward at the most bent variant, radians. */
const HUNCH_RAD = 0.24;

export type ListenerPosing = { position: Node<'vec3'>; normalView: Node<'vec3'> };

/** The posed vertex (world) and its normal (view), from the instance data and the vertex's part. */
export function listenerPosing(
  body: ListenersTuning['body'],
  widthRange: readonly number[],
): ListenerPosing {
  const t = perInstance();
  const b = attribute('instanceB', 'vec4');
  const face = b.x;
  const headTurn = b.y;
  const pose = b.z;
  const variant = b.w;
  const part = attribute('part', 'float');
  const isHead = is(part, PART.head);
  const isThigh = is(part, PART.thigh);
  const isShin = is(part, PART.shin);
  const isUpper = isHead.or(is(part, PART.body));
  const sit = select(is(pose, 1), float(1), float(0));
  const lie = select(is(pose, 2), float(1), float(0));
  // Width and hunch from two hashes of the variant.
  const width = mix(float(widthRange[0] ?? 1), float(widthRange[1] ?? 1), fract(variant.mul(7.13)));
  const depth = width.add(1).mul(0.5);

  const neck = vec3(0, body.neckM, body.neckForwardM);
  const waist = vec3(0, body.hipM + 0.1, 0);
  const knee = vec3(0, body.kneeM, 0);
  const thighM = body.hipM - body.kneeM;
  const headAngle = select(isHead, headTurn, float(0));
  const bend = select(
    isUpper,
    smoothstep(body.hipM + 0.05, body.neckM, positionGeometry.y),
    float(0),
  );
  const hunch = variant.mul(HUNCH_RAD).mul(bend);
  const quarter = Math.PI / 2;
  const thighAngle = select(isThigh, sit.mul(-quarter), float(0));
  const lieAngle = lie.mul(-quarter);

  // Position: widen, turn the head, bend the waist, seat, lay down.
  let p: Node<'vec3'> = vec3(
    positionGeometry.x.mul(width),
    positionGeometry.y,
    positionGeometry.z.mul(depth),
  );
  p = turnY(p.sub(neck), headAngle).add(neck);
  p = turnX(p.sub(waist), hunch).add(waist);
  p = turnX(p.sub(knee), thighAngle).add(knee);
  const lift = body.seatLiftM;
  const upperShift = vec3(0, sit.mul(body.kneeM - body.hipM + lift), 0);
  const thighShift = vec3(0, sit.mul(lift), sit.mul(thighM));
  const shinShift = vec3(0, 0, sit.mul(thighM));
  p = p.add(select(isUpper, upperShift, select(isShin, shinShift, thighShift)));
  p = turnX(p, lieAngle).add(vec3(0, lie.mul(body.lieM), lie.mul(body.heightM / 2)));
  const position = turnY(p.mul(t.scale), face).add(t.root);

  // The normal turns with it (the widening's skew left out: it's slight).
  let n: Node<'vec3'> = normalGeometry;
  n = turnY(n, headAngle);
  n = turnX(n, hunch);
  n = turnX(n, thighAngle);
  n = turnX(n, lieAngle);
  const world = turnY(n, face).normalize();
  return { position, normalView: cameraViewMatrix.mul(vec4(world, 0)).xyz.normalize() };
}

export type ListenerMaterialOptions = {
  readonly band: 'lod0' | 'lod1';
  readonly lods: LodUniforms;
  /** The weather's surface wetness, 0–1. */
  readonly wetness: Node<'float'>;
  readonly tuning: ListenersTuning;
};

export function createListenerMaterial(o: ListenerMaterialOptions): MeshStandardNodeMaterial {
  const m = o.tuning.material;
  const posing = listenerPosing(o.tuning.body, o.tuning.variety.width);
  const material = new MeshStandardNodeMaterial();
  material.name = `listener ${o.band}`;
  material.metalness = 0;
  material.positionNode = posing.position;
  material.normalNode = posing.normalView;
  // Per shade a touch lighter or darker.
  const variant = attribute('instanceB', 'vec4').w;
  const tone = fract(variant.mul(13.7)).mul(0.5).add(0.75);
  material.colorNode = vec4(rgb(m.color).mul(tone), 1);
  material.roughnessNode = float(m.roughness);
  wetMaterial(material, { wetness: o.wetness, porosity: m.porosity, film: m.film });
  // The cold rim: edges seen side-on glow faintly (fresnel), unlit, so the shape reads in the
  // dark and against the torch's pool.
  const toEye = positionView.negate().normalize();
  const facing = posing.normalView.dot(toEye).clamp(0, 1);
  material.emissiveNode = rgb(m.rimColor)
    .mul(pow(float(1).sub(facing), m.rimPower))
    .mul(m.rimStrength);
  material.maskNode = lodMask(o.band, o.lods, perInstance().distance);
  return material;
}
