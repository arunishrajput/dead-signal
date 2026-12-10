import { KIT } from '../buildings/kit';
import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Bhola Dhaba at the highway junction (P10.6; GDD §3, §4 Prologue, §6.2, §13): the hub and the
 * game's first interior. A 1997 Kumaon roadside dhaba under rusted tin: an open-fronted eating hall
 * (two wide openings onto a concrete verandah under a tin lean-to on wooden posts) with benches and
 * tables and the tea counter (pressure stove, kettle, a tray of glasses, an LPG cylinder, Bhola's
 * radio on a rack); behind it the back room where Bhola slept off 1986 (charpai, almirah, tin trunk,
 * a hurricane lantern, a calendar never turned past August 1986), through a door that creaks; the
 * STD/PCO booth against the hall's east wall (glazed, a rotary phone, the yellow board); outside a
 * hand-pump, a charpai and a bicycle; faded 1986 film posters on the outside walls.
 *
 * **Frame:** the POI stands turned 180° (`content/world/layout.ts`), so fronts (local +z) face the
 * road (world −z) and local (x, z) = (−860 − world x, −720 − world z). Everything sits north of the
 * roadside sign (local (−6.8, −13.1)) and west of Gurnam's truck (local (−24.7, −21.9)), clear of
 * the carriageway and of the spawn (the POI's centre, local (0, 0)). The back room's and the
 * booth's walls stand with their outside faces against the hall's (no coplanar faces); between the
 * hall's frameless doorway and the back-room door a stone sill fills the two walls' depth. Rooms:
 * the hall `town` (open-fronted: hard walls slapping back, little wet), the back room and the
 * booth `room`. Prices are written `2/-`, as in 1997 (the ₹ sign is from 2010).
 */

/** Hall, back room and booth corners (local): `at(origin, bx, y, bz)` places by building frame. */
const HALL = [-12, -25] as const;
const BACK = [-10, -28.23] as const;
const PCO = [-14.1725, -21] as const;
const at = (
  origin: readonly [number, number],
  bx: number,
  y: number,
  bz: number,
): [number, number, number] => [
  Math.round((origin[0] + bx) * 1e4) / 1e4,
  y,
  Math.round((origin[1] + bz) * 1e4) / 1e4,
];

const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  ...extra,
});

/** Wooden verandah posts on stone footings, under the lean-to's low edge. */
const post = (id: string, x: number) => ({
  id,
  spec: { kind: 'pillar' as const, height: 2.3, size: 0.14, slot: 'wood' as const },
  position: [x, 0.05, -16.65] as [number, number, number],
});

export const DHABA_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:dhaba',
  poi: 'poi:dhaba',
  buildings: [
    {
      // The eating hall: 8 × 6 m, front to the road.
      id: 'hall',
      position: at(HALL, 0, 0, 0),
      footprint: [8, 6],
      storeys: [
        {
          height: 3,
          enterable: true,
          reverb: 'town',
          openings: {
            // Two wide openings round a pier; no shutters (Bhola never closes).
            front: [
              { kind: 'shopfront', x: 0.6, width: 3.15 },
              { kind: 'shopfront', x: 4.25, width: 3.15 },
            ],
            // A frameless doorway 0.1 m wider each side than the back room's door behind it (the
            // leaf swings through it clear); a shuttered window west of the back room.
            back: [
              { kind: 'door', x: 2.5, width: 1.1, frame: false, door: { state: 'none' } },
              window(6.6, { width: 0.8, bars: true, shutters: 'closed' }),
            ],
            // West (x from the back): over the outside charpai.
            right: [window(3.5, { bars: true, shutters: 'open' })],
            // East (x from the front): behind the booth, over the sacks.
            left: [window(4, { bars: true, shutters: 'open' })],
          },
        },
      ],
      // Rusted tin, the ridge along the road: its front slope and gable ends show from the road.
      roof: { style: 'tin', shape: 'gable' },
      paint: { color: KIT.palette.mint, peel: 0.45, inside: '#d3cbb0' },
    },
    {
      // Bhola's back room, behind the hall: its front wall's outside face against the hall's back.
      id: 'back-room',
      position: at(BACK, 0, 0, 0),
      footprint: [4, 3],
      storeys: [
        {
          // Low: its roof's high edge stays under the hall's back eave.
          height: 2.3,
          enterable: true,
          reverb: 'room',
          openings: {
            front: [
              {
                kind: 'door',
                x: 2.5,
                width: 0.9,
                // The exit demo's door (BUILD_PLAN P10): it always creaks.
                // Locked (P11.10): its key waits in the PCO booth.
                door: { id: 'back-room', state: 'locked', hinge: 'right', creak: 1 },
              },
            ],
            back: [window(2.5, { width: 0.8, bars: true, shutters: 'closed' })],
          },
        },
      ],
      // Overhang 0.2: its front edge stays inside the hall's back wall.
      roof: { style: 'tin', shape: 'lean-to', eaves: 'back', pitchDeg: 10, overhangM: 0.2 },
      paint: { color: KIT.palette.mint, peel: 0.65, inside: '#b9c6c4' },
    },
    {
      // The STD/PCO booth: half-brick, glazed on the road and the junction sides, flat-roofed.
      id: 'pco',
      position: at(PCO, 0, 0, 0),
      footprint: [2, 2],
      storeys: [
        {
          height: 2.7,
          thickness: 0.115,
          enterable: true,
          reverb: 'room',
          openings: {
            front: [
              window(0.15, { width: 0.7, height: 1.1, shutters: 'none' }),
              {
                kind: 'door',
                x: 0.95,
                width: 0.9,
                height: 2,
                door: { id: 'pco', state: 'open', hinge: 'left' },
              },
            ],
            left: [window(0.3, { width: 1.4, height: 1.1, shutters: 'none' })],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.25 },
      paint: { color: KIT.palette.ochre, peel: 0.45, inside: '#d8d2c4' },
    },
  ],
  pieces: [
    // The verandah: a dry concrete apron under a tin lean-to (turned so its low edge faces the
    // road), meeting the hall's front wall at 2.75 m, under the hall's eave.
    {
      id: 'verandah',
      spec: { kind: 'slab', width: 8, depth: 2.5, thickness: 0.3 },
      position: [-12, 0.05, -19],
    },
    {
      id: 'verandah-roof',
      spec: {
        kind: 'roof',
        style: 'tin',
        shape: 'lean-to',
        width: 8,
        depth: 2.235,
        pitchDeg: 10,
        overhang: 0.12,
        infill: 'none',
      },
      position: [-4, 2.35, -16.65],
      yawDeg: 180,
    },
    post('post-east', -11.85),
    post('post-middle', -8),
    post('post-west', -4.15),
    // A stone sill across the two walls' depth between the hall and the back room.
    {
      id: 'sill',
      spec: { kind: 'slab', width: 1.1, depth: 0.23, thickness: 0.1 },
      position: [-9.5, 0.05, -25.23],
    },
  ],
  props: [
    // The tea counter behind the east opening: stove and kettle, glasses; the cylinder behind it.
    { id: 'counter', asset: 'mdl/tea-counter-01', position: at(HALL, 1.3, 0.02, 5.25) },
    {
      id: 'stove',
      asset: 'mdl/stove-pressure-01',
      position: at(HALL, 0.95, 0.92, 5.2),
      collider: 'none',
    },
    {
      id: 'kettle',
      asset: 'mdl/kettle-01',
      position: at(HALL, 0.95, 1.14, 5.2),
      yawDeg: 35,
      collider: 'none',
    },
    { asset: 'mdl/glass-tray-01', position: at(HALL, 1.75, 0.92, 5.28), collider: 'none' },
    { asset: 'mdl/gas-cylinder-01', position: at(HALL, 0.45, 0.02, 4.55) },
    // A rack on the east wall: spare glasses and a kettle, Bhola's transistor on the fourth shelf.
    { asset: 'mdl/shelf-wood-01', position: at(HALL, 0.305, 0.02, 3.6), yawDeg: 90 },
    {
      asset: 'mdl/glass-tray-01',
      position: at(HALL, 0.31, 0.531, 3.85),
      yawDeg: 80,
      collider: 'none',
    },
    {
      asset: 'mdl/kettle-01',
      position: at(HALL, 0.32, 0.941, 3.3),
      yawDeg: 120,
      collider: 'none',
    },
    {
      asset: 'mdl/stove-pressure-01',
      position: at(HALL, 0.3, 0.941, 3.9),
      collider: 'none',
    },
    {
      id: 'radio',
      asset: 'mdl/radio-transistor-01',
      position: at(HALL, 0.33, 1.351, 3.5),
      yawDeg: 90,
      collider: 'none',
    },
    { asset: 'mdl/sacks-01', position: at(HALL, 0.8, 0.02, 0.7) },
    // Three tables, six benches.
    { asset: 'mdl/table-wood-01', position: at(HALL, 4.6, 0.02, 3.9) },
    { asset: 'mdl/table-wood-01', position: at(HALL, 6.6, 0.02, 3.9) },
    { asset: 'mdl/table-wood-01', position: at(HALL, 5.6, 0.02, 1.7) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 4.6, 0.02, 3.3) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 4.6, 0.02, 4.5) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 6.6, 0.02, 3.3) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 6.6, 0.02, 4.5) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 5.6, 0.02, 1.1) },
    { asset: 'mdl/bench-wood-01', position: at(HALL, 5.6, 0.02, 2.3) },
    // On the verandah: a bench by the west post, stools before the counter.
    { asset: 'mdl/bench-wood-01', position: [-5.2, 0.05, -17] },
    { asset: 'mdl/stool-wood-01', position: [-10.2, 0.05, -18.2], yawDeg: 12 },
    { asset: 'mdl/stool-wood-01', position: [-9.3, 0.05, -18.05], yawDeg: -20 },
    // Outside: a charpai along the west wall, the hand-pump, a bicycle by the booth.
    { asset: 'mdl/charpai-01', position: [-2.5, 0, -19.8], yawDeg: 90 },
    { asset: 'mdl/hand-pump-01', position: [-2.6, 0, -23.5] },
    // Behind the back room (P14.7's hide spots): the water tank by the pump, the cooking fire's
    // woodpile on the other side.
    {
      id: 'water-tank',
      asset: 'mdl/water-tank-01',
      position: [-3.6, 0, -27.4],
      box: { center: [0, 0.65, 0], half: [0.6, 0.65, 0.6] },
    },
    {
      id: 'woodpile',
      asset: 'mdl/woodpile-01',
      position: [-12.9, 0, -27.6],
      yawDeg: 90,
      box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
    },
    { asset: 'mdl/bicycle-01', position: [-15, 0, -19.4], yawDeg: 8 },
    // The back room.
    { id: 'charpai', asset: 'mdl/charpai-01', position: at(BACK, 1.85, 0.02, 0.62) },
    {
      id: 'almirah',
      asset: 'mdl/almirah-steel-01',
      position: at(BACK, 0.385, 0.02, 1.2),
      yawDeg: 90,
    },
    { id: 'trunk', asset: 'mdl/tin-trunk-01', position: at(BACK, 3.3, 0.02, 0.5) },
    {
      id: 'lantern',
      asset: 'mdl/lantern-hurricane-01',
      position: at(BACK, 3.4, 0.42, 0.5),
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: at(BACK, 3.4, 0.02, 1.9), yawDeg: 25 },
    // The booth: a table against the back wall, the phone on it, a stool.
    { asset: 'mdl/table-wood-01', position: at(PCO, 1, 0.02, 0.43) },
    {
      id: 'phone',
      asset: 'mdl/phone-rotary-01',
      position: at(PCO, 1, 0.77, 0.42),
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: at(PCO, 1.6, 0.02, 1.05) },
  ].map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    { id: 'hall-bulb-front', kind: 'bulb', position: [-6.4, 2.75, -21.1] },
    { id: 'hall-bulb-back', kind: 'bulb', position: [-6.4, 2.8, -23.3] },
    { id: 'counter-tube', kind: 'tube', position: [-10.7, 2.6, -20.1], flicker: 0.35 },
    {
      id: 'back-room-lantern',
      kind: 'lantern',
      position: at(BACK, 3.4, 0.62, 0.5),
      flicker: 0.4,
      // Bhola's lantern under his locked door (P18.7, P16.8's (4)): he's in there. On the
      // doorway's stone sill (0.2 m up), just proud of the leaf's battens.
      leak: {
        door: 'back-room',
        position: at(HALL, 3.05, 0.205, -0.17),
        sizeM: [0.7, 0.016],
      },
    },
    { id: 'pco-bulb', kind: 'bulb', position: at(PCO, 1, 2.45, 1), intensity: 40, rangeM: 3.5 },
  ],
  markers: {
    // The road before the dhaba, facing it (clear of the sign's posts).
    front: { position: [-10.5, 0, -14], yawDeg: 0 },
    hall: { position: at(HALL, 2.9, 0.02, 3), yawDeg: 180 },
    'door-back-room': { position: at(HALL, 3.05, 0.02, 0.9), yawDeg: 0 },
    'back-room': { position: at(BACK, 2.6, 0.02, 1.8), yawDeg: 180 },
    pco: { position: at(PCO, 1.05, 0.02, 1.15), yawDeg: 0 },
  },
  hideSpots: [
    { id: 'charpai', kind: 'under-charpai', position: at(BACK, 1.85, 0.02, 0.62) },
    { id: 'almirah', kind: 'almirah', position: at(BACK, 0.385, 0.02, 1.2), yawDeg: 90 },
    // Crouched behind them, away from the road: their fronts face the back.
    { id: 'water-tank', kind: 'water-tank', position: [-3.6, 0, -27.4], yawDeg: 180 },
    { id: 'woodpile', kind: 'woodpile', position: [-12.9, 0, -27.6], yawDeg: 180 },
  ],
  interactables: [
    { id: 'phone', kind: 'phone', position: at(PCO, 1, 0.84, 0.42) },
    { id: 'radio', kind: 'radio', position: at(HALL, 0.33, 1.45, 3.5), yawDeg: 90 },
    { id: 'kettle', kind: 'kettle', position: at(HALL, 0.95, 1.25, 5.2) },
    // P16.1: Gurnam's cassette deck in his truck's cab (the truck is the highway's, P5.7: seen
    // from the dhaba's frame, its cab by the driver's open door), and a bench to sleep on.
    { id: 'truck-tape', kind: 'tape-player', position: [-27, 1.85, -24.05] },
    { id: 'bench', kind: 'rest', position: at(HALL, 5.6, 0.45, 2.3) },
  ],
  // Things to pick up (P11.3): table tops are 0.77 m, the rack's shelves 0.531 / 0.941 m, the
  // trunk's lid 0.42 m. The back-room key waits in the booth; the payal is in the trunk behind the
  // door it opens.
  items: [
    { id: 'cells', item: 'item:cell', count: 2, position: at(HALL, 4.35, 0.77, 3.75), yawDeg: 20 },
    { id: 'diyas', item: 'item:diya', count: 2, position: at(HALL, 6.45, 0.77, 3.8) },
    { id: 'salt', item: 'item:salt', position: at(HALL, 5.4, 0.77, 1.6) },
    { id: 'nails', item: 'item:nail', count: 3, position: at(HALL, 5.85, 0.77, 1.75), yawDeg: 70 },
    { id: 'matches', item: 'item:matches', position: at(HALL, 0.3, 0.941, 3.6), yawDeg: 90 },
    { id: 'oil', item: 'item:oil', position: at(HALL, 0.31, 0.531, 3.45) },
    // P16.7: Gurnam's trip sheet, fallen by his truck's open door.
    {
      id: 'gurnam-trip-sheet',
      document: 'doc:gurnam-trip-sheet',
      position: [-26.74, 0.02, -24.7],
      yawDeg: 40,
    },
    // P16.1: the Negis' transistor, kept eleven years beside Bhola's own on the rack's top shelf.
    { id: 'negi-radio', item: 'item:radio', position: at(HALL, 0.31, 1.351, 3.88), yawDeg: 90 },
    {
      id: 'back-room-key',
      item: 'item:key-dhaba-back-room',
      position: at(PCO, 1.4, 0.77, 0.35),
      yawDeg: 30,
    },
    // Papers to read (P11.6): the station's circular by the booth's phone, a newspaper cutting on
    // a hall table, Sharda's letter to Bhola on the back room's trunk.
    {
      id: 'circular',
      document: 'doc:monitoring-circular-1008',
      position: at(PCO, 0.6, 0.77, 0.45),
      yawDeg: 10,
    },
    {
      id: 'cutting',
      document: 'doc:darpan-kalaghat-emptied',
      position: at(HALL, 6.85, 0.77, 4.05),
      yawDeg: -15,
    },
    {
      id: 'sharda-letter',
      document: 'doc:sharda-to-bhola',
      position: at(BACK, 3.05, 0.42, 0.45),
      yawDeg: 5,
    },
  ],
  // The back room's tin trunk (P11.10), opened from the front of its lid: the iron nails Bhola
  // has kept by his bed since 1986 (P17.1: the payal is Kamini's daughter's, in the haveli).
  containers: [
    {
      id: 'trunk',
      position: at(BACK, 3.3, 0.4, 0.68),
      items: [{ item: 'item:nail', count: 3 }],
    },
  ],
  decals: [
    // Outside: the booth's board over its door, the tea board on the hall's east pier, two 1986
    // posters from the Rajmahal Talkies (one seen from the spawn).
    {
      id: 'pco-board',
      kind: 'board',
      position: at(PCO, 1, 2.36, 2.0575),
      sizeM: [1.8, 0.48],
      paint: '#e3b81f',
      lines: [
        { text: 'STD · ISD · PCO', size: 0.44 },
        { text: 'एस.टी.डी. · पी.सी.ओ.', size: 0.36 },
      ],
    },
    {
      id: 'tea-board',
      kind: 'board',
      position: at(HALL, 0.24, 1.55, 6.115),
      sizeM: [0.55, 0.75],
      paint: '#7a1f1a',
      art: 'tea',
      lines: [{ text: 'चाय', size: 0.8 }],
    },
    {
      id: 'poster-musafir',
      kind: 'poster',
      position: at(HALL, 8.115, 1.55, 2.2),
      yawDeg: 90,
      sizeM: [0.7, 1],
      paint: '#1d2a4a',
      art: 'moon',
      lines: [
        { text: 'रात का मुसाफ़िर', size: 0.42 },
        { text: 'RAAT KA MUSAFIR', size: 0.16 },
        { text: 'राजमहल टॉकीज़ · रोज़ 3 शो', size: 0.16 },
      ],
    },
    {
      id: 'poster-phool',
      kind: 'poster',
      position: at(BACK, 4.115, 1.4, 1.5),
      yawDeg: 90,
      sizeM: [0.55, 0.8],
      paint: '#5a1426',
      art: 'rose',
      lines: [
        { text: 'दो फूल', size: 0.45 },
        { text: 'DO PHOOL', size: 0.2 },
      ],
    },
    // Inside: the menu over the back tables, a calendar by the rack, one in the back room stuck
    // at August 1986, one in the booth.
    {
      id: 'menu',
      kind: 'board',
      position: at(HALL, 4.6, 1.85, 0.115),
      sizeM: [1.4, 0.95],
      paint: '#25392f',
      lines: [
        { text: 'भोला ढाबा', size: 0.24 },
        { text: 'चाय 2/-  ·  दाल 8/-', size: 0.17 },
        { text: 'रोटी 1/-  ·  चावल 5/-', size: 0.17 },
        { text: 'सब्ज़ी 6/-  ·  परांठा 4/-', size: 0.17 },
      ],
      interior: true,
    },
    {
      id: 'calendar-hall',
      kind: 'calendar',
      position: at(HALL, 0.115, 1.75, 2.6),
      yawDeg: 90,
      sizeM: [0.4, 0.6],
      art: 'sun',
      month: '1997-08',
      lines: [{ text: 'जोशी जनरल स्टोर · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'calendar-1986',
      kind: 'calendar',
      position: at(BACK, 3.885, 1.65, 1.6),
      yawDeg: -90,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lotus',
      month: '1986-08',
      lines: [{ text: 'पंत किराना भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'calendar-pco',
      kind: 'calendar',
      position: at(PCO, 1.9425, 1.6, 0.8),
      yawDeg: -90,
      sizeM: [0.3, 0.45],
      paint: '#6b2a5c',
      art: 'lamp',
      month: '1997-08',
      lines: [{ text: 'बिष्ट रेडियो सर्विस', size: 0.9 }],
      interior: true,
    },
  ],
});

/** Whether a local point is inside the hall, the back room or the booth (interior props). */
function isInside(p: readonly number[]): boolean {
  const within = (o: readonly [number, number], w: number, d: number) =>
    (p[0] ?? 0) > o[0] && (p[0] ?? 0) < o[0] + w && (p[2] ?? 0) > o[1] && (p[2] ?? 0) < o[1] + d;
  return within(HALL, 8, 6) || within(BACK, 4, 3) || within(PCO, 2, 2);
}
