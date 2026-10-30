import { KIT } from '../buildings/kit';
import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The test prefab (P10.2, `?level=kit` at the `prefab` marker): everything the format expresses on
 * one small plot, fronts facing POI +z. A two-storey lime-washed house (both floors rooms, the
 * ground floor split by a partition with a door, a balcony on pillars over a slab porch, chhajjas
 * over the front windows, an outside flight up the right wall to a side door, a slate gable); a
 * shop under an RCC roof with a half-open rolling shutter and an awning; a brick lean-to shed with
 * an open doorway. Inside: a charpai to hide under, a trunk, a table with a lantern, a gas
 * cylinder in the shop, a bench in the yard (P10.7 props), a bulb and a tube light.
 */
const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  ...extra,
});

export const TEST_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:test',
  poi: 'poi:test',
  buildings: [
    {
      id: 'house',
      position: [0, 0, 0],
      footprint: [7, 5],
      storeys: [
        {
          enterable: true,
          openings: {
            front: [
              window(1, { bars: true, shutters: 'open', awning: true }),
              { kind: 'door', x: 3, width: 1, door: { id: 'house-front', hinge: 'left' } },
              window(5, { bars: true, shutters: 'open', awning: true }),
            ],
            back: [window(1.5, { shutters: 'closed' }), window(4.5)],
            right: [window(1.5, { bars: true })],
            left: [window(2, { shutters: 'open', glass: false })],
          },
          // Two rooms on the ground floor: the partition 4 m along x, a door in it.
          partitions: [
            {
              from: [4, 0],
              to: [4, 5],
              openings: [
                { kind: 'door', x: 2, width: 0.9, door: { hinge: 'right', state: 'open' } },
              ],
            },
          ],
        },
        {
          enterable: true,
          floor: 'wood',
          reverb: 'room',
          openings: {
            // Onto the balcony.
            front: [window(1, { shutters: 'closed' }), { kind: 'door', x: 3, width: 1 }, window(5)],
            back: [window(1.5), window(4.5, { bars: true })],
            // At the top of the outside flight.
            right: [{ kind: 'door', x: 3.9, width: 0.9, door: { state: 'locked' } }],
            left: [window(2, { shutters: 'closed' })],
          },
        },
      ],
      roof: { style: 'slate' },
      paint: { color: KIT.palette.skyBlue, peel: 0.35 },
      balconies: [{ storey: 1, edge: 'front', x: 2, width: 3, depth: 1.2, railing: 'metal' }],
      // Up the right wall (x = 0 at its front end as you face it), to the side door.
      stairs: [{ storey: 0, edge: 'right', x: 0.2, climbs: 'left' }],
    },
    {
      id: 'shop',
      position: [10, 0, 0],
      footprint: [5, 4],
      storeys: [
        {
          enterable: true,
          openings: {
            front: [{ kind: 'shopfront', x: 1, width: 3, rolling: 0.5, awning: true }],
            back: [{ kind: 'door', x: 2, width: 1, door: { id: 'shop-back', state: 'locked' } }],
            right: [window(1.5, { bars: true, shutters: 'closed' })],
          },
        },
      ],
      roof: { style: 'rcc' },
      paint: { color: KIT.palette.mint, peel: 0.5, inside: '#d8d2c4' },
    },
    {
      id: 'shed',
      position: [-6, 0, 1],
      footprint: [4, 3],
      storeys: [
        {
          height: 2.4,
          thickness: 0.115,
          outside: 'masonry',
          inside: 'masonry',
          plinth: false,
          openings: {
            front: [
              { kind: 'door', x: 0.6, width: 0.9, height: 2, door: { state: 'none' } },
              window(2.3, { width: 0.9, bars: true, glass: false }),
            ],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', eaves: 'back', infill: 'tin' },
      paint: { color: '#d8d2c4', peel: 0.9 },
    },
  ],
  pieces: [
    // A slab porch before the house door, and pillars under the balcony's outer corners.
    {
      id: 'porch',
      spec: { kind: 'slab', width: 3, depth: 1.5, thickness: 0.3, outdoor: true },
      position: [2, 0.1, 5.12],
    },
    { id: 'pillar-a', spec: { kind: 'pillar', height: 2.78 }, position: [2.2, 0.1, 6.15] },
    { id: 'pillar-b', spec: { kind: 'pillar', height: 2.78 }, position: [4.8, 0.1, 6.15] },
  ],
  props: [
    {
      id: 'charpai',
      asset: 'mdl/charpai-01',
      position: [1.6, 0.02, 2.6],
      yawDeg: 90,
      box: { center: [0, 0.22, 0], half: [0.95, 0.22, 0.45] },
      interior: true,
    },
    {
      id: 'trunk',
      asset: 'mdl/tin-trunk-01',
      position: [3.2, 0.02, 0.6],
      box: { center: [0, 0.2, 0], half: [0.375, 0.2, 0.225] },
      interior: true,
    },
    {
      asset: 'mdl/table-wood-01',
      position: [5.5, 0.02, 2.5],
      box: { center: [0, 0.375, 0], half: [0.6, 0.375, 0.35] },
      interior: true,
    },
    {
      id: 'lantern',
      asset: 'mdl/lantern-hurricane-01',
      position: [5.7, 0.77, 2.4],
      collider: 'none',
      interior: true,
    },
    {
      asset: 'mdl/gas-cylinder-01',
      position: [14.3, 0.02, 0.6],
      box: { center: [0, 0.335, 0], half: [0.16, 0.335, 0.16] },
      interior: true,
    },
    {
      asset: 'mdl/bench-wood-01',
      position: [6.2, 0, 6.8],
      yawDeg: 90,
      box: { center: [0, 0.225, 0], half: [0.75, 0.225, 0.16] },
    },
  ],
  lights: [
    { id: 'house-bulb', kind: 'bulb', position: [2, 2.7, 2.5], color: '#ffd9a0', rangeM: 6 },
    { id: 'shop-tube', kind: 'tube', position: [12.5, 2.8, 2], flicker: 0.3, on: false },
  ],
  markers: {
    front: { position: [3.5, 0, 10] },
    inside: { position: [2, 0.02, 3.5], yawDeg: 180 },
  },
  hideSpots: [{ id: 'charpai', kind: 'under-charpai', position: [1.6, 0.02, 2.6], yawDeg: 90 }],
  interactables: [{ id: 'lantern', kind: 'lantern', position: [5.7, 0.77, 2.4] }],
  triggers: [{ id: 'house-door', center: [3.5, 1, 5.6], half: [0.6, 1, 0.4] }],
  audioZones: [{ id: 'shop', center: [12.5, 1.5, 2], half: [2.3, 1.5, 1.8], sound: 'room-tone' }],
});
