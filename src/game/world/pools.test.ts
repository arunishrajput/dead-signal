import { isFlagKey } from '@content/narrative/flags';
import type { Condition } from '@content/schemas/narrative.schema';
import { PoolsSchema } from '@content/schemas/pool.schema';
import { KALAGHAT } from '@content/world/layout';
import { POOLS } from '@content/world/pools';
import { conditionFlags } from '@game/narrative/conditions';
import { describe, expect, it } from 'vitest';
import { barrierUp, poolTargetY, stepLevel } from './pools';

describe('standing water (P17.1)', () => {
  const [def] = PoolsSchema.parse([
    {
      id: 'pool:t',
      poi: 'poi:t',
      rect: { x0: -1, z0: -1, x1: 1, z1: 1 },
      levels: [
        { y: 5 },
        { y: 3, when: { flag: 'flag:t.a' } },
        { y: 1, when: { flag: 'flag:t.b' } },
      ],
      drainMPerS: 0.1,
      color: '#000000',
      roughness: 0.1,
    },
  ]);
  if (!def) throw new Error('no pool');

  it('stands at the last level whose condition holds', () => {
    const flags = new Set<string>();
    const holds = (c: Condition) => 'flag' in c && flags.has(c.flag);
    expect(poolTargetY(def, holds)).toBe(5);
    flags.add('flag:t.a');
    expect(poolTargetY(def, holds)).toBe(3);
    flags.add('flag:t.b');
    expect(poolTargetY(def, holds)).toBe(1);
    // A later valve without the earlier still drains to it (order is the levels').
    flags.delete('flag:t.a');
    expect(poolTargetY(def, holds)).toBe(1);
  });

  it('eases toward the target without overshooting', () => {
    expect(stepLevel(5, 3, 0.1, 1)).toBeCloseTo(4.9);
    expect(stepLevel(3.05, 3, 0.1, 1)).toBe(3);
    expect(stepLevel(1, 3, 0.1, 2)).toBeCloseTo(1.2);
  });

  it('keeps a barrier up while the water is over its foot by more than wading depth', () => {
    expect(barrierUp(def, 3.6, 5)).toBe(true);
    expect(barrierUp(def, 3.6, 3.95)).toBe(true);
    expect(barrierUp(def, 3.6, 3.85)).toBe(false);
  });

  it('content: real POIs, declared flags, levels falling', () => {
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    for (const p of POOLS) {
      expect(pois.has(p.poi), p.poi).toBe(true);
      for (const l of p.levels) {
        if (l.when) for (const f of conditionFlags(l.when)) expect(isFlagKey(f), f).toBe(true);
      }
      for (let i = 1; i < p.levels.length; i++) {
        expect(p.levels[i]?.y ?? 0).toBeLessThan(p.levels[i - 1]?.y ?? 0);
      }
    }
  });
});
