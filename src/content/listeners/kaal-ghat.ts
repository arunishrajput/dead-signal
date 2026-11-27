import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:kaal-ghat (P17.2, GDD §2.3, §8.4, §14): those still at the cremation ground
 * the night the names were read, a week into the cholera's burning. In the POI's frame
 * (`content/pois/kaal-ghat.ts`, not turned: +x east, +z north, y over the pad); `placements.ts`
 * lists it. Ramdeen the pyre keeper stands at his wood shed's open front looking over the pyres, a
 * man stands at the entrance's bell, mourners stand beside three of the pyres (two at the last),
 * sit on the ghat's upper steps, on its landing and lower down, and one on the north bastion's
 * parapet over the gorge. Their heads turn to Ramdeen's transistor on the shed's floor.
 *
 * Seated on a step: `y` is 0.45 under the step they sit on (their feet two steps lower). Moving, a
 * shade walks on the highest floor under it: the flagstones and the bastions' tops (0.05), and the
 * ghat's flights as bands of four or five steps at their middle step's height (a band is at most
 * 0.65 m from its steps), the landing and the apron.
 */

/** The flights' risers and treads (`kaal-ghat.ts`): 17 of 0.3088 m on 0.33 m from x −20.5 down. */
const RISE = 0.3088;
const TREAD = 0.33;
const r3 = (v: number): number => Math.round(v * 1e3) / 1e3;
/** Step k (0 = the top tread) of the upper flight: its top, and its middle in x. */
const upper = (k: number) => ({ y: r3(0.05 - RISE * k), x: r3(-20.5 - TREAD * (k + 0.5)) });
/** Step j (0 = level with the landing) of the lower flight. */
const lower = (j: number) => ({ y: r3(-5.2 - RISE * j), x: r3(-27.91 - TREAD * (j + 0.5)) });

/** A band of a flight's steps as a floor (k0 … k1 inclusive) at its middle step's height. */
function band(at: (k: number) => { y: number; x: number }, k0: number, k1: number) {
  const top = at(k0);
  const bottom = at(k1);
  return {
    x0: r3(bottom.x - TREAD / 2),
    z0: -34,
    x1: r3(top.x + TREAD / 2),
    z1: -24,
    y: at((k0 + k1) / 2).y,
  };
}

export const KAAL_GHAT_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:kaal-ghat',
  listeners: [
    // Ramdeen at his shed's open front, looking over the pyres.
    ['stand', 6.4, 0, 7.6, -90],
    // A man at the bell by the road, facing it.
    ['stand', -10.65, 0, 26.5, -90],
    // Mourners beside the pyres (pyre-2, pyre-4, two at pyre-5), facing them.
    ['stand', -12.6, 0.05, -12.7, -60],
    ['stand', -15.9, 0.05, 0.3, -55],
    ['stand', -17.2, 0.05, 9.2, -110],
    ['stand', -17.3, 0.05, 6.8, -75],
    // On the ghat's upper steps (on step 2, two apart), its landing's edge and lower down, facing
    // the river.
    ['sit', upper(2).x, r3(upper(2).y - 0.45), -27.0, -90],
    ['sit', upper(2).x, r3(upper(2).y - 0.45), -30.6, -90],
    ['sit', -27.75, r3(-5.2 - 0.45), -25.8, -90],
    ['sit', lower(3).x, r3(lower(3).y - 0.45), -31.5, -90],
    // On the north bastion's parapet at its river end, over the gorge.
    ['sit', -34.85, 0.2, -22.7, -90],
  ],
  floors: [
    // The flagstones (the terrace's four slabs) and the bastions' tops and the ghat's head.
    { x0: -19.5, z0: -21, x1: -8, z1: -8, y: 0.05 },
    { x0: -21.5, z0: -8, x1: -9, z1: 4, y: 0.05 },
    { x0: -23.5, z0: 4, x1: -10, z1: 14, y: 0.05 },
    { x0: -35, z0: -36.6, x1: -8, z1: -34, y: 0.05 },
    { x0: -35, z0: -24, x1: -8, z1: -21, y: 0.05 },
    { x0: -20.5, z0: -34, x1: -8, z1: -24, y: 0.05 },
    // The upper flight in four bands, the landing, the lower flight in four, the apron.
    band(upper, 0, 4),
    band(upper, 5, 8),
    band(upper, 9, 12),
    band(upper, 13, 16),
    { x0: -27.91, z0: -34, x1: -26.11, z1: -24, y: -5.2 },
    band(lower, 0, 4),
    band(lower, 5, 8),
    band(lower, 9, 12),
    band(lower, 13, 16),
    { x0: -35, z0: -34, x1: -33.52, z1: -24, y: -10.45 },
  ],
};
