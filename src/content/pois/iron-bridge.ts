import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The iron bridge (P17.2; GDD §4 Night 4, §6.2, §13): the ghat road's old riveted truss over the
 * Syahi Gad, built by the PWD in 1934, filling the road's gap over the gorge. A Pratt pony truss
 * (`mdl/truss-bridge-01`) of ten panels, 35 m between its bearings: two trusses either side of a
 * timber deck on iron stringers and floor beams, gusset plates at every panel point, knee braces,
 * iron handrails inside the trusses, all rusted through what's left of its grey-green paint; on
 * coursed-stone abutments (`mdl/bridge-abutment-01`) at each bank, rust bled down their faces from
 * the bearings, low parapets with end pillars beside the road; a cast plaque on the west parapet
 * (`लोक निर्माण विभाग · कालाघाट` / `लोहे का पुल · १९३४`). A pony truss, not a through truss: the
 * road's power line crosses the gorge along it, 2.8 m north of its axis and 4.6–5.5 m over the
 * deck, where overhead bracing would have been.
 *
 * **Frame:** the POI is turned 90° (world = (380 + z, −250 − x)); its origin's y is the river's
 * bed under (380, −250), −11.254. The road's ribbon stops at the gorge (P5: no ribbon where the
 * ground falls away) at world (363.43, −241.83) on the west bank and (399.02, −262.00) on the east,
 * both at road height −2.55 (the ribbons' crown −2.46): a 40.91 m chord at local yaw 29.54°. The
 * bridge lies on that chord (its frame: origin the deck's top at the chord's middle, `a` along it
 * to the east, `c` across it toward the downstream side), the deck's top 3 cm over the ribbons'
 * crown and running on 1 m past each ribbon's end, so it meets the road on both banks with no step.
 */

type V3 = [number, number, number];

const r3 = (v: number): number => Math.round(v * 1e3) / 1e3;

/** The road's ends in the POI's frame (local x = −(world z + 250), z = world x − 380). */
const WEST: [number, number] = [-8.17, -16.57];
const EAST: [number, number] = [12.0, 19.02];
const MID: [number, number] = [(WEST[0] + EAST[0]) / 2, (WEST[1] + EAST[1]) / 2];
const CHORD = Math.hypot(EAST[0] - WEST[0], EAST[1] - WEST[1]);
/** Along the chord (east) and across it (+c: the downstream, south-south-west side). */
const ALONG: [number, number] = [(EAST[0] - WEST[0]) / CHORD, (EAST[1] - WEST[1]) / CHORD];
const ACROSS: [number, number] = [ALONG[1], -ALONG[0]];
/** The bridge's yaw in the POI's frame (a prop's +z along the chord). */
const YAW = r3((Math.atan2(ALONG[0], ALONG[1]) * 180) / Math.PI);
/** The deck's top (the wheel runners): world −2.43, over the POI's origin at −11.254. */
const DECK = 8.824;
/** Along the axis: the bearings, the deck's ends (over the abutments), the abutments' backs. */
const SPAN = 17.5;
const DECK_END = 21.5;
const ABUT_BACK = 21.7;
/** Across: the trusses, the handrails' tops, the parapets on the abutments. */
const TRUSS_C = 3.0;
const RAIL_C = 2.78;
const RAIL_TOP = 1.08;
const PARAPET_C = 3.7;

/** A point of the bridge's frame (a along, c across, y over the deck) in the POI's. */
function at(a: number, c: number, y = 0): V3 {
  return [
    r3(MID[0] + a * ALONG[0] + c * ACROSS[0]),
    r3(DECK + y),
    r3(MID[1] + a * ALONG[1] + c * ACROSS[1]),
  ];
}

/** A box in the bridge's frame: centre (a, c, y over the deck), half extents (across, up, along). */
function box(a: number, c: number, y: number, half: V3, surface: 'tin' | 'wood' | 'stone') {
  return { center: at(a, c, y), half, yawDeg: YAW, surface };
}

/** Player yaws facing east and west along the deck (forward = (−sin, −cos)). */
const FACE_EAST = r3((Math.atan2(-ALONG[0], -ALONG[1]) * 180) / Math.PI);
const FACE_WEST = r3((Math.atan2(ALONG[0], ALONG[1]) * 180) / Math.PI);

const input: PoiPrefabInput = {
  id: 'prefab:iron-bridge',
  poi: 'poi:iron-bridge',
  props: [
    {
      id: 'truss',
      asset: 'mdl/truss-bridge-01',
      position: at(0, 0),
      yawDeg: YAW,
      collider: 'none',
    },
    // The abutments: their faces at the bearings, their fronts toward the span.
    {
      id: 'abutment-west',
      asset: 'mdl/bridge-abutment-01',
      position: at(-SPAN, 0),
      yawDeg: YAW,
      collider: 'none',
    },
    {
      id: 'abutment-east',
      asset: 'mdl/bridge-abutment-01',
      position: at(SPAN, 0),
      yawDeg: r3(YAW + 180),
      collider: 'none',
    },
  ],
  colliders: [
    // The deck, end to end over the abutments (its top the runners').
    box(0, 0, -0.06, [2.95, 0.06, DECK_END], 'wood'),
    // Both trusses, up to 1.7 m: the rails hold; they run on past the bearings to the parapets.
    box(0, TRUSS_C, 0.85, [0.2, 0.85, 18.3], 'tin'),
    box(0, -TRUSS_C, 0.85, [0.2, 0.85, 18.3], 'tin'),
    // The abutments' bodies (the bed to the deck's underside) and their parapets.
    ...[-1, 1].flatMap((s) => [
      box(
        s * (SPAN + (ABUT_BACK - SPAN) / 2),
        0,
        -4.85,
        [3.9, 4.75, (ABUT_BACK - SPAN) / 2],
        'stone',
      ),
      box(s * 19.9, PARAPET_C, 0.4, [0.2, 0.5, 1.8], 'stone'),
      box(s * 19.9, -PARAPET_C, 0.4, [0.2, 0.5, 1.8], 'stone'),
    ]),
  ],
  markers: {
    // On the deck at each end (over the abutments), facing along it.
    'west-end': { position: at(-19.2, 0), yawDeg: FACE_EAST },
    'east-end': { position: at(19.2, 0), yawDeg: FACE_WEST },
    // Mid-span, facing the ghat's side (east, along the road on to Kaal Ghat).
    middle: { position: at(0, 0), yawDeg: FACE_EAST },
    // On the river's bed beneath the bridge (0.26 m under the origin there), toward its east bank.
    under: { position: [at(7.5, 0)[0], -0.26, at(7.5, 0)[2]], yawDeg: FACE_WEST },
    // On the downstream handrail's top at mid-span: a letter tied there.
    'collectible-1': { position: at(0, RAIL_C, RAIL_TOP), yawDeg: FACE_EAST },
    // Where `?spawn=iron-bridge` stands (the world's POI marker takes it, on the ground): on the
    // west road 1 m short of the deck, facing the bridge (not on the river's bed under it).
    approach: { position: [at(-22.5, 0)[0], 8.7, at(-22.5, 0)[2]], yawDeg: FACE_EAST },
  },
  // P17.2 (orchestrator): the boatman's letter, tied to the handrail at mid-span (tale 18).
  items: [
    {
      id: 'boatman-letter',
      document: 'doc:boatman-letter',
      position: at(0, RAIL_C, RAIL_TOP),
      yawDeg: FACE_EAST,
    },
  ],
  decals: [
    // The cast plaque on the west abutment's downstream parapet, facing the roadway.
    {
      id: 'plaque',
      kind: 'board',
      position: at(-19.6, PARAPET_C - 0.21, 0.42),
      yawDeg: r3((Math.atan2(-ACROSS[0], -ACROSS[1]) * 180) / Math.PI),
      sizeM: [1.1, 0.42],
      paint: '#3a3631',
      lines: [
        { text: 'लोक निर्माण विभाग · कालाघाट', size: 0.42 },
        { text: 'लोहे का पुल · १९३४', size: 0.4 },
      ],
    },
  ],
};

export const IRON_BRIDGE_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
