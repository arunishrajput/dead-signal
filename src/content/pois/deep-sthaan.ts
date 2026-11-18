import type { PoiId, PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * A Deep Sthaan (GDD §5, §7.11): a roadside shrine and the game's save point. A whitewashed stone
 * niche a metre square under a slate gable, on a stone plinth, its mouth to the road; inside, a
 * stone smeared with sindoor and a clay diya, unlit until the player lights it (the
 * `deep-sthaan` spot: hold to light, then choose where to save). Once lit, its lamp burns for good
 * (the world deltas' `lit`).
 *
 * **Frame:** the POI's origin is the ground at the shrine's centre (on the road's verge); local +z,
 * the niche's mouth, faces the road (`yawDeg` in the layout). The plinth runs a metre down into
 * the ground, so a slope or an embankment's edge never shows under it.
 */

const PLINTH = { width: 1.6, depth: 1.5, top: 0.4, thickness: 1.4 } as const;
const BODY = { size: 1, height: 1.15, wall: 0.25 } as const;
const FLOOR = PLINTH.top;

const input = (poi: PoiId): PoiPrefabInput => ({
  id: `prefab:${poi.slice('poi:'.length)}`,
  poi,
  // A metre-square niche: past this it's a few pixels, and nine draws (P16: the dhaba's budget).
  shellM: 70,
  castM: 15,
  buildings: [
    {
      id: 'niche',
      // The footprint's (0, 0) corner: the body stands centred on the plinth, mouth to +z.
      position: [-BODY.size / 2, FLOOR, -BODY.size / 2],
      footprint: [BODY.size, BODY.size],
      storeys: [
        {
          height: BODY.height,
          thickness: BODY.wall,
          // Concrete like the plinth's sides (P16.8: a masonry floor was a kit material of its
          // own, a draw at every Deep Sthaan, six on High).
          floor: 'concrete',
          plinth: false,
          outside: 'paint',
          inside: 'paint',
          openings: {
            front: [
              {
                kind: 'door',
                x: 0.22,
                width: 0.56,
                height: 0.72,
                frame: false,
                door: { state: 'none' },
              },
            ],
          },
        },
      ],
      roof: { style: 'slate', shape: 'gable', pitchDeg: 32, overhangM: 0.22, infill: 'paint' },
      // Limewash gone grey with monsoons, the inside blackened by lamp smoke.
      paint: { color: '#dcd6c6', peel: 0.25, inside: '#3d342c' },
    },
  ],
  pieces: [
    {
      id: 'plinth',
      spec: {
        kind: 'slab',
        width: PLINTH.width,
        depth: PLINTH.depth,
        thickness: PLINTH.thickness,
        top: 'slate',
        bottom: 'concrete',
        outdoor: true,
      },
      position: [-PLINTH.width / 2, PLINTH.top, -PLINTH.depth / 2],
    },
  ],
  props: [
    {
      id: 'stone',
      asset: 'mdl/sindoor-stone-01',
      position: [0, FLOOR + 0.01, -0.12],
      scale: 0.45,
      collider: 'none',
    },
    { id: 'diya', asset: 'mdl/diya-01', position: [0, FLOOR + 0.01, 0.12], collider: 'none' },
  ],
  lights: [
    {
      id: 'diya',
      position: [0, FLOOR + 0.18, 0.2],
      kind: 'oil-lamp',
      flicker: 0.6,
      on: false,
      interior: false,
    },
  ],
  interactables: [{ id: 'diya', kind: 'deep-sthaan', position: [0, FLOOR + 0.06, 0.12] }],
  // Where `?spawn=sthaan-…` puts the player: on the verge before its mouth, the diya in reach
  // (~1.7 m from the eye; interaction reaches 2.2 m).
  markers: { approach: { position: [0, 0, 1.4], yawDeg: 180 } },
});

/**
 * The shrines (layout POIs, `content/world/layout.ts`): one on each road out of the valley,
 * (P16.1) one at the junction for the Prologue, (P16.7) four on the first nights' roads: eight.
 */
export const DEEP_STHAAN_POIS = [
  'poi:sthaan-highway',
  'poi:sthaan-ghat',
  'poi:sthaan-ridge',
  'poi:sthaan-old-road',
  'poi:sthaan-midway',
  'poi:sthaan-phc-lane',
  'poi:sthaan-haveli-drive',
  'poi:sthaan-relay-gate',
] as const satisfies readonly PoiId[];

export const DEEP_STHAAN_PREFABS: readonly PoiPrefab[] = DEEP_STHAAN_POIS.map((poi) =>
  PoiPrefabSchema.parse(input(poi)),
);

/** The spot's kind (`content/interaction/spots.ts`) and the `interactable:used` tag it sends. */
export const DEEP_STHAAN_SPOT = 'deep-sthaan';

export function isDeepSthaan(poi: string): boolean {
  return (DEEP_STHAAN_POIS as readonly string[]).includes(poi);
}
