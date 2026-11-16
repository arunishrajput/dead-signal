import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Jan Vani relay station, as Night 1 finds it (P16.3, GDD §4 "Shor"): its gate, chained, where
 * the service road reaches the station's pad from the west-south-west, between two wings of the
 * compound wall, with the station's board. The mast stands behind (`content/tuning/mast.ts`, drawn
 * always). The station itself, the staff quarters and the climb are P17's.
 *
 * **Frame:** the POI's (unturned: local = world axes), the pad's centre at +120 m. The gate's line
 * runs across the road at (−38, −13), along `a` = (−0.327, 0.945); its face looks out down the road.
 */
const GATE = [-38, -13] as const;
const wall = {
  kind: 'wall' as const,
  width: 14,
  height: 2.2,
  thickness: 0.23,
  plinth: true,
  outside: 'masonry' as const,
  inside: 'masonry' as const,
};
const post = { kind: 'pillar' as const, height: 2.6, size: 0.45, slot: 'masonry' as const };

const input: PoiPrefabInput = {
  id: 'prefab:relay-station',
  poi: 'poi:relay-station',
  pieces: [
    // The wings run along −a (yaw 71°), their outside faces looking out down the road.
    { id: 'wall-north', spec: wall, position: [-43.53, 0, 2.97], yawDeg: 71 },
    { id: 'wall-south', spec: wall, position: [-37.05, 0, -15.74], yawDeg: 71 },
    { id: 'post-north', spec: post, position: [-38.9, 0, -10.4], yawDeg: 71 },
    { id: 'post-south', spec: post, position: [-37.1, 0, -15.6], yawDeg: 71 },
  ],
  props: [
    {
      id: 'gate',
      asset: 'mdl/gate-iron-01',
      position: [GATE[0], 0, GATE[1]],
      yawDeg: -109,
      box: { center: [0, 1.1, 0], half: [2.6, 1.1, 0.15] },
    },
  ],
  decals: [
    {
      id: 'board',
      kind: 'board',
      position: [-39.91, 1.45, -7.84],
      yawDeg: -109,
      sizeM: [1.9, 0.9],
      paint: '#e7e1cc',
      lines: [
        { text: 'जन वाणी · कालाघाट रिले केंद्र', size: 0.3 },
        { text: 'JAN VANI · KALAGHAT RELAY STATION', size: 0.18 },
        { text: 'प्रवेश निषेध · NO ENTRY', size: 0.22 },
      ],
    },
  ],
  markers: {
    // On the road before the gate, facing it.
    gate: { position: [-40.84, 0, -13.98], yawDeg: -109 },
  },
};

export const RELAY_STATION_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
