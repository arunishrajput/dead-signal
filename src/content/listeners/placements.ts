import { BAOLI_LISTENERS } from './baoli';
import { BUS_STAND_LISTENERS } from './bus-stand';
import { HAVELI_LISTENERS } from './haveli';
import { KAAL_GHAT_LISTENERS } from './kaal-ghat';
import { PHC_HOSTEL_LISTENERS } from './phc-hostel';
import { POST_EXCHANGE_LISTENERS } from './post-exchange';
import { RELAY_STATION_LISTENERS } from './relay-station';
import type { ListenerPlacements } from './schema';
import { ListenerPlacementsSchema } from './schema';
import { STAFF_QUARTERS_LISTENERS } from './staff-quarters';
import { TALKIES_LISTENERS } from './talkies';

/**
 * The Listeners as placed today (P14.6, GDD §8.4: "placed authentically: by radios, at stalls, on
 * beds"): by hand at the three POIs with prefabs (Bhola Dhaba, the bazaar, the Bhairav Mandir),
 * then seeded fills where the town would have stood that night: the chowk before the radio shop,
 * and the verges of the roads near those POIs (P16.2: the bus stand's shades are its own file's, in
 * the bus and the shelter). P16–P17 add the cinema's seats, the
 * houses and the hostel. Coordinates per `schema.ts`: hand placements in their POI's frame (the
 * prefabs' own, `content/pois/*.ts`), fills in the world's.
 */
export const LISTENER_PLACEMENTS: ListenerPlacements = ListenerPlacementsSchema.parse({
  pois: [
    {
      // The frame turns 180° onto the world (the fronts, local +z, face the road to the south).
      // The hall: x −12 … −4, z −25 … −19 (front), floor 0.02; tables at (−7.4, −21.1),
      // (−5.4, −21.1), (−6.4, −23.3), a bench either side of each (z ∓ 0.6); Bhola's radio on the
      // rack at the west wall. The verandah: z −19 … −16.5, its top 0.05.
      poi: 'poi:dhaba',
      listeners: [
        ['sit', -7.8, 0.02, -21.7, 0],
        ['sit', -7.0, 0.02, -21.7, 0],
        ['sit', -7.4, 0.02, -20.5, 180],
        ['sit', -5.0, 0.02, -21.7, 0],
        ['sit', -5.8, 0.02, -20.5, 180],
        ['sit', -5.0, 0.02, -20.5, 180],
        ['sit', -6.8, 0.02, -23.9, 0],
        ['sit', -6.0, 0.02, -23.9, 0],
        ['sit', -6.4, 0.02, -22.7, 180],
        // Before the rack, facing Bhola's radio.
        ['stand', -11.0, 0.02, -22.2, -90],
        // The verandah: the bench by the west post, the stools before the counter.
        ['sit', -5.6, 0.05, -17, 0],
        ['sit', -4.8, 0.05, -17, 0],
        ['sit', -10.2, 0.05, -18.2, 192],
        ['sit', -9.3, 0.05, -18.05, 160],
        ['stand', -8.5, 0.05, -17.3, 8],
        ['stand', -6.9, 0.05, -17.7, -15],
        // Outside: on the charpai along the west wall (feet to the road), by the hand-pump.
        ['lie', -2.5, 0, -19.8, 0],
        ['stand', -2.0, 0, -22.9, -135],
      ],
      floors: [
        { x0: -12, z0: -25, x1: -4, z1: -19, y: 0.02 },
        { x0: -12, z0: -19, x1: -4, z1: -16.5, y: 0.05 },
        { x0: -10, z0: -28.23, x1: -6, z1: -25.23, y: 0.02 },
        { x0: -14.1725, z0: -21, x1: -12.1725, z1: -19, y: 0.02 },
      ],
    },
    {
      // The frame is the world's. The tea stall: x −6.4 … −0.4, z 11 (front) … 16; its awning's
      // apron z 8.6 … 10.9. The radio shop: x 9.6 … 14.6, z 11 … 17. The street's flags x 1.1 …
      // 8.2 from z 11 north, the shut shops' platforms (otla, 0.16 high) before their shutters.
      poi: 'poi:bazaar',
      listeners: [
        // Mohan's: on the benches by the table, behind the counter.
        ['sit', -1.15, 0.02, 13.0, -90],
        ['sit', -1.15, 0.02, 13.8, -90],
        ['sit', -2.55, 0.02, 13.4, 90],
        ['stand', -5.3, 0.02, 12.4, 180],
        // Under the awning: both benches, the stools, two at the counter.
        ['sit', -6.05, 0.05, 9.5, 90],
        ['sit', -6.05, 0.05, 10.3, 90],
        ['sit', -0.85, 0.05, 9.85, -88],
        ['sit', -1.6, 0.05, 9.3, 165],
        ['sit', -5.4, 0.05, 9.4, 210],
        ['stand', -3.3, 0.05, 9.7, 0],
        ['stand', -2.5, 0.05, 9.25, 20],
        // Bisht Radio Service: at the workbench, before the shelf of sets, at the counter outside.
        ['sit', 10.85, 0.02, 14.3, -90],
        ['stand', 12.0, 0.02, 15.7, 0],
        ['stand', 11.4, 0, 10.3, 0],
        ['stand', 12.7, 0, 10.0, -12],
        ['stand', 10.3, 0, 9.6, 20],
        // Before the shut shops, facing their shutters: the west row, then the east.
        ['stand', 0.35, 0.16, 18.0, -90],
        ['stand', 0.4, 0.16, 19.7, -90],
        ['stand', 0.55, 0.16, 24.7, -90],
        ['stand', 0.15, 0.16, 27.2, -90],
        ['stand', 0.2, 0.16, 29.6, -90],
        ['sit', 8.95, 0.16, 19.2, -90],
        ['sit', 8.95, 0.16, 20.0, -90],
        ['stand', 8.9, 0.16, 23.9, 90],
        ['stand', 9.25, 0.16, 29.1, 90],
        ['stand', 9.2, 0.16, 31.2, 90],
        // In the street, facing down it to the chowk.
        ['stand', 4.0, 0.04, 25.3, 180],
        ['stand', 5.6, 0.04, 28.6, 200],
        ['stand', 3.0, 0.04, 31.6, 170],
        ['stand', 6.6, 0.04, 17.4, 190],
      ],
      floors: [
        { x0: 1.1, z0: 11, x1: 8.2, z1: 34.2, y: 0.04 },
        { x0: -0.285, z0: 16.6, x1: 0.815, z1: 20.9, y: 0.16 },
        { x0: -0.085, z0: 21.7, x1: 1.015, z1: 25.2, y: 0.16 },
        { x0: -0.485, z0: 25.9, x1: 0.615, z1: 30.5, y: 0.16 },
        { x0: 8.585, z0: 17.5, x1: 9.685, z1: 22, y: 0.16 },
        { x0: 8.285, z0: 22.7, x1: 9.385, z1: 26.2, y: 0.16 },
        { x0: 8.685, z0: 28.2, x1: 9.785, z1: 33.8, y: 0.16 },
        { x0: -6.6, z0: 8.585, x1: -0.2, z1: 10.885, y: 0.05 },
        { x0: -6.4, z0: 11, x1: -0.4, z1: 16, y: 0.02 },
        { x0: 9.6, z0: 11, x1: 14.6, z1: 17, y: 0.02 },
      ],
    },
    {
      // The frame is the world's less (−160, −260). The platform (jagati) x −19 … −8, z −5 … 5,
      // 0.6 up; the cella x −17 … −13 with its door east on z = 0; the bell beam at x −10.4. Its
      // devotees face the door. They never wake: the horror never comes into the mandir (GDD §14).
      poi: 'poi:mandir',
      wakes: false,
      listeners: [
        ['stand', -11.7, 0.6, -0.7, -90],
        ['stand', -11.9, 0.6, 0.6, -90],
        ['stand', -8.5, 0.6, -1.7, -90],
        ['stand', -8.4, 0.6, 1.8, -95],
        ['stand', -10.9, 0.6, -3.6, -60],
        ['stand', -10.6, 0.6, 3.7, -120],
        ['stand', -12.3, 0.6, 3.4, -170],
        // The forecourt, and round the peepal's platform.
        ['stand', -6.1, 0, -2.6, -80],
        ['stand', -6.3, 0, 2.4, -100],
        ['stand', -5.1, 0, 3.6, -110],
        ['stand', -5.5, 0, 6.1, 0],
        ['stand', -3.6, 0, 8.3, -90],
      ],
      floors: [
        { x0: -19, z0: -5, x1: -8, z1: 5, y: 0.6 },
        { x0: -16.6, z0: -1.6, x1: -13.4, z1: 1.6, y: 0.62 },
        { x0: -8, z0: -1.5, x1: -7.4, z1: 1.5, y: 0.45 },
        { x0: -7.4, z0: -1.5, x1: -6.8, z1: 1.5, y: 0.2 },
        { x0: -7, z0: 6.5, x1: -4, z1: 9.5, y: 0.45 },
      ],
    },
    // P16's POIs, each in its own file.
    TALKIES_LISTENERS,
    BUS_STAND_LISTENERS,
    POST_EXCHANGE_LISTENERS,
    PHC_HOSTEL_LISTENERS,
    // P17's, each in its own file.
    HAVELI_LISTENERS,
    BAOLI_LISTENERS,
    KAAL_GHAT_LISTENERS,
    RELAY_STATION_LISTENERS,
    STAFF_QUARTERS_LISTENERS,
  ],
  areas: [
    {
      // The chowk, turned to the radio shop: the town came out to hear it.
      id: 'chowk',
      center: [3, -3],
      radiusM: 10,
      count: 26,
      spacingM: 1.2,
      toward: [12.1, 14],
      jitterDeg: 35,
      avoid: [
        { at: [-5, -9], radiusM: 2.4 },
        { at: [-1.5, -7.5], radiusM: 1.1 },
        { at: [10.5, -8.5], radiusM: 2.3 },
        { at: [-11, 2.1], radiusM: 1.6 },
      ],
    },
  ],
  roads: [
    {
      id: 'highway-dhaba',
      road: 'road:highway',
      near: [-800, -690],
      radiusM: 190,
      spacingM: 9,
      groupMax: 3,
      verge: [0.6, 2.6],
      jitterDeg: 25,
      avoid: [{ at: [-860, -720], radiusM: 10 }],
    },
    {
      id: 'highway-mandir',
      road: 'road:highway',
      near: [-100, -300],
      radiusM: 170,
      spacingM: 10,
      groupMax: 3,
      verge: [0.6, 2.6],
      jitterDeg: 25,
    },
    {
      id: 'highway-town',
      road: 'road:highway',
      near: [5, -105],
      radiusM: 60,
      spacingM: 9,
      groupMax: 3,
      verge: [0.6, 2.6],
      jitterDeg: 25,
      avoid: [{ at: [40, -60], radiusM: 14 }],
    },
    {
      id: 'mandir-lane',
      road: 'road:mandir-lane',
      near: [-105, -264],
      radiusM: 50,
      spacingM: 8,
      groupMax: 2,
      verge: [0.4, 1.8],
      jitterDeg: 25,
      avoid: [{ at: [-160, -260], radiusM: 27 }],
    },
    {
      id: 'ridge-service',
      road: 'road:ridge-service',
      near: [25, 115],
      radiusM: 60,
      spacingM: 11,
      groupMax: 2,
      verge: [0.5, 2],
      jitterDeg: 25,
    },
    {
      id: 'phc-lane',
      road: 'road:phc-lane',
      near: [-140, 48],
      radiusM: 70,
      spacingM: 11,
      groupMax: 3,
      verge: [0.4, 2],
      jitterDeg: 25,
      avoid: [{ at: [-60, 30], radiusM: 26 }],
    },
  ],
  footprintMarginM: 0.6,
  markerClearM: 1.5,
  spawnClearM: 3,
  vergeMaxStepM: 1.6,
});
