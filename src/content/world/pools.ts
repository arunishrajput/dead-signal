import type { PoolDef } from '../schemas/pool.schema';
import { PoolsSchema } from '../schemas/pool.schema';

/**
 * Standing water (P17.1). The baoli's tank (GDD §4 Night 3: "descend as the water level drops via
 * valves"): its 10 × 10 m footprint (brief P17-T1's contract), full at 5.0 m, each valve dropping
 * it a landing (3.4, 1.8) and the last leaving puddles on the floor. Black, still water under the
 * gibbous moon. The barriers across each flight's top step come from the built baoli (P17-T1).
 */
export const POOLS: readonly PoolDef[] = PoolsSchema.parse([
  {
    id: 'pool:baoli',
    poi: 'poi:baoli',
    rect: { x0: -5, z0: -5, x1: 5, z1: 5 },
    levels: [
      { y: 5 },
      { y: 3.4, when: { flag: 'flag:n3.valve-1' } },
      { y: 1.8, when: { flag: 'flag:n3.valve-2' } },
      { y: 0.1, when: { flag: 'flag:n3.valve-3' } },
    ],
    drainMPerS: 0.09,
    barriers: [],
    color: '#0c1410',
    roughness: 0.06,
  },
]);
