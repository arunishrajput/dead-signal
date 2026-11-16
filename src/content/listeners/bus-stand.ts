import type { z } from 'zod';
import type { ListenerPlacementSchema, PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:bus-stand (P16.2, GDD §8.4): the last bus down, its driver and 11
 * passengers still in their seats facing the road ahead, three waiting under the shelter and the
 * booking clerk on his stool. In the POI's frame (`content/pois/bus-stand.ts`: local = world −
 * (40, −60)); `placements.ts` lists it.
 *
 * The bus stands at (2.3, 7) facing west (yaw −90): a seat's middle in the model's frame (x across,
 * +x its door side; y along, its front at −y) is at local (2.3 + y, 7 + x). Its floor is 0.95 m up;
 * seats in 2 + 2 rows at y = −1.15 + 0.75 i (their middles at x ±0.48 and ±0.92), a seat behind
 * the door on the right at y −1.9, the bench across the back at y 4.2, the driver's seat at
 * (−0.7, −3.55). Seated passengers face the front (−x: faceDeg −90). Heads turn to the driver's
 * transistor on the dashboard (no model: `radios`).
 */
const FLOOR = 0.95;

/** A passenger in the bus at model (x, y). */
const passenger = (x: number, y: number): z.input<typeof ListenerPlacementSchema> => [
  'sit',
  2.3 + y,
  FLOOR,
  7 + x,
  -90,
];

export const BUS_STAND_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:bus-stand',
  listeners: [
    // The driver, then the passengers row by row.
    passenger(-0.7, -3.55),
    passenger(-0.92, -1.9),
    passenger(0.48, -1.15),
    passenger(-0.92, -1.15),
    passenger(0.92, -0.4),
    passenger(-0.48, 0.35),
    passenger(-0.92, 0.35),
    passenger(0.92, 1.1),
    passenger(-0.92, 1.85),
    passenger(0.48, 1.85),
    passenger(0.92, 2.6),
    passenger(0.3, 4.2),
    // Under the shelter: two on the benches, one at the platform's edge, all turned to the bus.
    ['sit', 0.6, 0.2, 12.67, 180],
    ['sit', 4, 0.2, 12.67, 180],
    ['stand', 6.4, 0.2, 10.2, 175],
    // The clerk in the booth, facing his ticket window.
    ['sit', 10.2, 0.02, 11.5, 180],
  ],
  floors: [
    // The bus's floor, and the platform.
    { x0: -2.3, z0: 5.82, x1: 7, z1: 8.18, y: FLOOR },
    { x0: -1.5, z0: 9.6, x1: 9.5, z1: 13.2, y: 0.2 },
  ],
  // The driver's transistor on the dashboard behind the windscreen.
  radios: [[-2.28, 1.6, 7]],
};
