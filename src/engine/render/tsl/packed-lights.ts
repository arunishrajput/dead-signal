import { dot, float, int, Loop, max, mix, pow, saturate, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { VolumetricLightNodes } from '../post/volumetric';

/**
 * How a beam stands out (P10.5b, dust motes): fine dust shows where a narrow beam crosses a dark
 * room, not round a lamp that lights the whole room. A light counts only near its axis (fully
 * within `innerDeg`, not past `outerDeg`); a light whose own cone is wider than `outerDeg` counts
 * × `wideShare` (narrower than `innerDeg`: fully).
 */
export type PackedLightBeam = {
  readonly innerDeg: number;
  readonly outerDeg: number;
  readonly wideShare: number;
};

const DEG = Math.PI / 180;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The share of a light's contribution `beam` keeps (CPU twin of `packedLightAt`'s, for tests and
 * tuning): `axisCos` the cosine between its axis and the way to the point, `coneCos` its cone's.
 */
export function beamShare(beam: PackedLightBeam, axisCos: number, coneCos: number): number {
  const inner = Math.cos(beam.innerDeg * DEG);
  const outer = Math.cos(beam.outerDeg * DEG);
  const core = smooth(outer, inner, axisCos);
  return core * (beam.wideShare + (1 - beam.wideShare) * smooth(outer, inner, coneCos));
}

/**
 * TSL: light from the volumetric pass's packed spot lights (the torch, lit lamps) reaching `p`,
 * × `gain`: each one's cone, inverse square and three's range window, unshadowed; with `beam`,
 * only near each light's axis and wide lamps faint (`PackedLightBeam`). What lights particles that
 * have no surface to shade: rain (P7.4), dust motes, drips and mist (P7.7). Call it inside a `Fn`
 * (it declares a variable).
 */
export function packedLightAt(
  lights: VolumetricLightNodes,
  p: Node<'vec3'>,
  gain: number,
  beam?: PackedLightBeam,
): Node<'vec3'> {
  const sum = vec3(0).toVar();
  const inner = beam ? Math.cos(beam.innerDeg * DEG) : 1;
  const outer = beam ? Math.cos(beam.outerDeg * DEG) : 0;
  Loop({ start: int(0), end: lights.count, type: 'int', condition: '<' }, ({ i }) => {
    const { posRange, dirCos, colorCos } = lights.element(i);
    const toLight = posRange.xyz.sub(p);
    const d2 = dot(toLight, toLight);
    const l = toLight.div(max(d2, 1e-6).sqrt());
    const axis = dot(l.negate(), dirCos.xyz);
    const cone = smoothstep(dirCos.w, colorCos.w, axis);
    const range2 = posRange.w.mul(posRange.w);
    const fade = pow(saturate(float(1).sub(pow(d2.div(range2), 2))), 2);
    let k: Node<'float'> = cone.mul(fade).div(max(d2, 1)).mul(gain);
    if (beam) {
      const core = smoothstep(outer, inner, axis);
      const narrow = mix(beam.wideShare, 1, smoothstep(outer, inner, dirCos.w));
      k = k.mul(core.mul(narrow));
    }
    sum.addAssign(colorCos.xyz.mul(k));
  });
  return sum;
}
