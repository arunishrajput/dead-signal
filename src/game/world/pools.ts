import type { Condition } from '@content/schemas/narrative.schema';
import type { PoolDef } from '@content/schemas/pool.schema';

/** The surface a pool's story asks for: the last level whose condition holds (P17.1). */
export function poolTargetY(def: PoolDef, holds: (c: Condition) => boolean): number {
  let y = def.levels[0]?.y ?? 0;
  for (const level of def.levels) if (level.when && holds(level.when)) y = level.y;
  return y;
}

/** The surface eased toward `target` at `rateMPerS` over `dtS` (never past it). */
export function stepLevel(current: number, target: number, rateMPerS: number, dtS: number): number {
  const step = rateMPerS * dtS;
  if (Math.abs(target - current) <= step) return target;
  return current + Math.sign(target - current) * step;
}

/** Whether a barrier stands with the surface at `y`: more than `wadeM` of water over its foot. */
export function barrierUp(def: PoolDef, footY: number, y: number): boolean {
  return y > footY + def.wadeM;
}
