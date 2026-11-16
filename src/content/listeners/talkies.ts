import type { z } from 'zod';
import type { ListenerPlacementSchema, PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:talkies (P16.2, GDD §8.4): the audience of the last show, still in their
 * seats facing the screen (34 of the 176, gaps between them, nobody in an aisle), a customer at the
 * snack counter, the booking clerk on his stool, and the projectionist standing at his projector.
 * In the POI's frame (`content/pois/talkies.ts`: local = world − (−60, 30)); `placements.ts` lists
 * it.
 *
 * The seats: rows at x (9 stalls on the floor, 0.02; 2 on the raised "balcony", 0.47), four
 * four-seat rows a row across z, each seat's middle 0.04 m forward (−x) of its row and at ±0.26
 * or ±0.78 along it. Seated shades face the screen (−x: faceDeg −90). The back row's aisle seat
 * in the north-middle block stays empty: the transistor is on it.
 *
 * Floors: the stage and the balcony's dais. The projection room upstairs gets none: floors have no
 * storeys (a shade takes the highest floor under it), so one at 3.6 m over the lobby would lift
 * the lobby's shades onto it once they move; the projectionist steps down to the ground when he
 * moves instead (unseen, as they all move).
 */
const ROWS = [-8.5, -7.6, -6.7, -5.8, -4.9, -4, -3.1, -2.2, -1.3, 0.25, 1.2] as const;
const BLOCKS = [-14.85, -12.75, -9.25, -7.15] as const;
const SEATS = [-0.78, -0.26, 0.26, 0.78] as const;
const STALLS_Y = 0.02;
const BALCONY_Y = 0.47;

/** Who sat where: [row, block, seat] (indices into the arrays above). */
const AUDIENCE: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 1, 3],
  [1, 2, 0],
  [1, 3, 1],
  [2, 0, 2],
  [2, 1, 1],
  [2, 2, 2],
  [3, 1, 0],
  [3, 1, 1],
  [3, 2, 3],
  [3, 3, 2],
  [4, 0, 3],
  [4, 2, 0],
  [4, 2, 1],
  [5, 1, 2],
  [5, 1, 3],
  [5, 2, 2],
  [5, 3, 0],
  [6, 0, 1],
  [6, 1, 3],
  [6, 2, 1],
  [7, 1, 1],
  [7, 2, 0],
  [7, 2, 3],
  [7, 3, 3],
  [8, 0, 2],
  [8, 1, 2],
  [8, 2, 2],
  [9, 1, 3],
  [9, 2, 0],
  [9, 2, 1],
  [10, 1, 2],
  [10, 2, 2],
];

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

const seated = AUDIENCE.map(([row, block, seat]): z.input<typeof ListenerPlacementSchema> => {
  const x = ROWS[row] ?? 0;
  return [
    'sit',
    r3(x - 0.04),
    row >= 9 ? BALCONY_Y : STALLS_Y,
    r3((BLOCKS[block] ?? 0) + (SEATS[seat] ?? 0)),
    -90,
  ];
});

export const TALKIES_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:talkies',
  listeners: [
    ...seated,
    // The lobby: a customer at the snack counter, the clerk on his stool in the booking office.
    ['stand', 6.8, 0.02, -7.15, 0],
    ['sit', 8.1, 0.02, -14.55, 90],
    // Upstairs, the projectionist at his projector's operating side, facing it.
    ['stand', 4.3, 3.6, -10.35, 180],
  ],
  floors: [
    { x0: -14.885, z0: -16.885, x1: 2.885, z1: -5.115, y: 0.02 },
    { x0: 3.345, z0: -16.885, x1: 9.115, z1: -5.115, y: 0.02 },
    { x0: -14.885, z0: -16.885, x1: -12, z1: -5.115, y: 0.62 },
    { x0: -0.4, z0: -15.9, x1: 1.9, z1: -6.1, y: 0.47 },
  ],
  // The transistor on the back row's middle seat.
  radios: [[1.16, 1.0, -10.03]],
};
