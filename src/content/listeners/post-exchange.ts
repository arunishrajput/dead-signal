import type { z } from 'zod';
import type { PoiListenersSchema } from './schema';

/**
 * The Listeners at poi:post-exchange (P16.4, GDD §8.4): the postmaster at his desk, the sorting
 * room's clerks, a clerk behind the counter and a short queue before it, one waiting on a bench,
 * and upstairs the operator at the switchboard. In the POI's frame (`content/pois/post-exchange.ts`:
 * the world's less (70, 40), y over the pad); `placements.ts` lists it.
 *
 * Floors: the sorting wing and the postmaster's room at their floor, and over the office the
 * exchange's (3.4 m): a moving shade takes the highest floor under it, so the hall's shades rise to
 * the exchange as they close in on a player up there, where Night 2's broadcast finds him. That
 * floor stops `move.groundResampleM` (0.75 m) inside the office's outer walls: a shade's height is
 * looked up again only every 0.75 m, so one walking out through a wall has dropped to the ground
 * before it shows outside (with the floor to the walls, shades chasing a player shunted outside
 * froze where they came through, in the air 3.4 m up). The switchboard is a radio for their heads:
 * the broadcast comes down its lines.
 */
export const POST_EXCHANGE_LISTENERS: z.input<typeof PoiListenersSchema> = {
  poi: 'poi:post-exchange',
  listeners: [
    // The postmaster on his stool at his desk, facing it.
    ['sit', -15.2, 0.02, 9.3, 180],
    // A clerk at the sorting table, another before the pigeonholes.
    ['sit', -9.6, 0.02, 14, -90],
    ['stand', -7, 0.02, 16.15, 0],
    // Behind the east grille, the clerk; before it a short queue; one on the west bench.
    ['sit', -2.95, 0.02, 9.7, 180],
    ['stand', -2.85, 0.02, 7.3, 0],
    ['stand', -2.95, 0.02, 6.6, 5],
    ['stand', -2.75, 0.02, 5.9, -5],
    ['sit', -10.6, 0.02, 5.4, 0],
    // Upstairs, the operator on his stool at the board, facing it.
    ['sit', -11.75, 3.4, 7.75, -90],
  ],
  floors: [
    { x0: -12.25, z0: 5.75, x1: -1.75, z1: 11.25, y: 3.4 },
    { x0: -11, z0: 12.23, x1: -3, z1: 17.23, y: 0.02 },
    { x0: -17.23, z0: 8, x1: -13.23, z1: 12, y: 0.02 },
  ],
  // The switchboard's jack panel.
  radios: [[-12.485, 4.6, 8.5]],
};
