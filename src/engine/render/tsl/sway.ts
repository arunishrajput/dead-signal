/**
 * Wind sway for vegetation (ARCHITECTURE §9.1, P5.6): a world-space vertex offset from the global
 * wind (`engine/render/wind.ts`). A plant leans downwind with the local strength (gusts rolling
 * through), rocks back and forth at its own rate and phase, and its leaves flutter. Add the result
 * to the world position in `positionNode` (instanced meshes at the origin: `positionLocal` there
 * is already in world space, three applies the instance matrix first).
 */
import { float, sin, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { WindUniforms } from '../wind';
import { windStrengthNode } from '../wind';

export type SwayOptions = {
  /** The plant's root in world x, z (one value per plant: everyone on it sways together). */
  readonly root: Node<'vec2'>;
  /** A per-plant phase in [0, 1), so neighbours don't sway in step. */
  readonly phase: Node<'float'>;
  /** How much this vertex bends with the stem: 0 at the root, 1 at the top (e.g. (y / h)²). */
  readonly bend: Node<'float'>;
  /** How far the top moves at strength 1, m. */
  readonly amplitudeM: number;
  /** The stem's own rocking rate, Hz (stiff trunks slow, grass fast). */
  readonly swayHz: number;
  /** Leaf flutter: its weight at this vertex (0 wood … 1 leaf tip), size and rate. */
  readonly flutter?: {
    readonly weight: Node<'float'>;
    readonly amplitudeM: number;
    readonly hz: number;
  };
  /** Where the flutter's phase comes from (default the root): a world position varies it. */
  readonly flutterAt?: Node<'vec3'>;
};

const TAU = Math.PI * 2;

/** The world-space offset for one vertex (vec3). */
export function windSway(wind: WindUniforms, o: SwayOptions): Node<'vec3'> {
  const strength = windStrengthNode(wind, o.root);
  const t = wind.time;
  // Lean downwind with the strength, plus a rocking that grows with it.
  const rock = sin(t.mul(o.swayHz * TAU).add(o.phase.mul(TAU))).mul(strength.mul(0.7).add(0.15));
  const push = strength.mul(0.6).add(rock.mul(0.4)).mul(o.bend).mul(o.amplitudeM);
  const dir = wind.direction;
  // The stem shortens a little as it bends, so the top doesn't stretch.
  let offset: Node<'vec3'> = vec3(
    dir.x.mul(push),
    push.abs().mul(-0.25).mul(o.bend),
    dir.y.mul(push),
  );
  if (o.flutter) {
    const f = o.flutter;
    const at = o.flutterAt ?? vec3(o.root.x, float(0), o.root.y);
    const p = at.x.mul(1.7).add(at.y.mul(2.3)).add(at.z.mul(1.3)).add(o.phase.mul(TAU));
    const w = t.mul(f.hz * TAU).add(p);
    const amount = f.weight.mul(f.amplitudeM).mul(strength.add(0.1));
    offset = offset.add(
      vec3(sin(w), sin(w.mul(1.371).add(1.1)).mul(0.6), sin(w.mul(0.83).add(2.3))).mul(amount),
    );
  }
  return offset;
}
