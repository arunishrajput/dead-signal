import { dot, float, int, Loop, max, pow, saturate, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { VolumetricLightNodes } from '../post/volumetric';

/**
 * TSL: light from the volumetric pass's packed spot lights (the torch, lit lamps) reaching `p`,
 * × `gain`: each one's cone, inverse square and three's range window, unshadowed. What lights
 * particles that have no surface to shade: rain (P7.4), dust motes, drips and mist (P7.7).
 * Call it inside a `Fn` (it declares a variable).
 */
export function packedLightAt(
  lights: VolumetricLightNodes,
  p: Node<'vec3'>,
  gain: number,
): Node<'vec3'> {
  const sum = vec3(0).toVar();
  Loop({ start: int(0), end: lights.count, type: 'int', condition: '<' }, ({ i }) => {
    const { posRange, dirCos, colorCos } = lights.element(i);
    const toLight = posRange.xyz.sub(p);
    const d2 = dot(toLight, toLight);
    const l = toLight.div(max(d2, 1e-6).sqrt());
    const cone = smoothstep(dirCos.w, colorCos.w, dot(l.negate(), dirCos.xyz));
    const range2 = posRange.w.mul(posRange.w);
    const fade = pow(saturate(float(1).sub(pow(d2.div(range2), 2))), 2);
    sum.addAssign(colorCos.xyz.mul(cone.mul(fade).div(max(d2, 1)).mul(gain)));
  });
  return sum;
}
