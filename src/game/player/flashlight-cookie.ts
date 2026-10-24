import { abs, dot, exp, Fn, float, length, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Node, SpotLight } from 'three/webgpu';

/**
 * The torch's light cookie (GDD §7.2), procedural TSL instead of a texture. three's
 * `SpotLightNode` calls `light.colorNode(coord)` with the light-projected coordinate (xy in [0, 1]
 * across the cone; the cone edge touches the sides) and multiplies the beam by the result, on
 * WebGPU and WebGL alike. It must be a TSL `Fn`: the lights' cache key calls its `getCacheKey()`.
 * The look: the beam fills `1 / spillScale` of the light's cone with a softly hot core, the
 * brighter ring a steel reflector throws, a faint dark spot from the bulb and a few fine scratches
 * on the lens; outside it, a dim spill fades to the cone's edge.
 */

// Art constants: hand-placed scratches in beam space ([-1, 1]² across the beam, +y up).
const SCRATCHES: readonly {
  readonly angleRad: number;
  readonly offset: number;
  readonly center: number;
  readonly halfLength: number;
  readonly width: number;
  readonly strength: number;
}[] = [
  { angleRad: 0.35, offset: 0.18, center: -0.1, halfLength: 0.55, width: 0.008, strength: 0.35 },
  { angleRad: 1.9, offset: -0.32, center: 0.2, halfLength: 0.35, width: 0.006, strength: 0.3 },
  { angleRad: 2.6, offset: 0.41, center: 0.05, halfLength: 0.25, width: 0.01, strength: 0.25 },
  { angleRad: 0.95, offset: -0.05, center: 0.35, halfLength: 0.2, width: 0.005, strength: 0.3 },
  { angleRad: 2.2, offset: 0.08, center: -0.45, halfLength: 0.3, width: 0.007, strength: 0.2 },
];

const BASE = 0.8;
const CORE_GAIN = 0.3;
const CORE_RADIUS = 0.75;
const RING_RADIUS = 0.72;
const RING_WIDTH = 0.08;
const RING_GAIN = 0.22;
const BULB_RADIUS = 0.12;
const BULB_SHADOW = 0.25;
const MAX_SCRATCH = 0.6;

/** Softness of the beam's edge, as a share of the beam's radius on each side. */
const BEAM_EDGE = 0.12;

// The return type is TSL's inferred Fn node type, named LightColorNode below.
export function flashlightCookie(spillScale: number, spillLevel: number) {
  return Fn(([coord]: [Node<'vec3'>]) => {
    // Cone space ([-1, 1], the light's cone edge at 1), then beam space (the beam's edge at 1).
    const cone = coord.xy.sub(0.5).mul(2);
    const coneR = length(cone);
    const p = cone.mul(spillScale);
    const r = length(p);
    const core = smoothstep(CORE_RADIUS, 0, r).mul(CORE_GAIN);
    const ringT = r.sub(RING_RADIUS).div(RING_WIDTH);
    const ring = exp(ringT.mul(ringT).negate()).mul(RING_GAIN);
    const bulb = float(1).sub(smoothstep(BULB_RADIUS, 0, r).mul(BULB_SHADOW));
    let scratch: Node<'float'> = float(0);
    for (const s of SCRATCHES) {
      // Distance across the scratch line, and position along it (a finite segment, faded ends).
      const across = vec2(Math.cos(s.angleRad), Math.sin(s.angleRad));
      const along = vec2(-Math.sin(s.angleRad), Math.cos(s.angleRad));
      const d = abs(dot(p, across).sub(s.offset)).div(s.width);
      const t = abs(dot(p, along).sub(s.center));
      const line = exp(d.mul(d).negate()).mul(smoothstep(s.halfLength, s.halfLength * 0.6, t));
      scratch = scratch.add(line.mul(s.strength));
    }
    const lens = float(BASE)
      .add(core)
      .add(ring)
      .mul(bulb)
      .mul(float(1).sub(scratch.min(MAX_SCRATCH)));
    const inBeam = smoothstep(1 + BEAM_EDGE, 1 - BEAM_EDGE, r);
    const spill = smoothstep(1, 1 / spillScale, coneR).mul(spillLevel);
    const level = mix(spill, lens, inBeam);
    return vec3(level, level, level);
  });
}

export type LightColorNode = ReturnType<typeof flashlightCookie>;

/**
 * Sets a spot light's cookie. `colorNode` is read by three's SpotLightNode but isn't in
 * @types/three 0.186's SpotLight (a typing gap), hence the widened type.
 */
export function setLightCookie(light: SpotLight, cookie: LightColorNode): void {
  const target: SpotLight & { colorNode?: LightColorNode } = light;
  target.colorNode = cookie;
}
