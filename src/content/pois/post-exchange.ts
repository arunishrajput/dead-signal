import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Post Office and Telephone Exchange (P16.4; GDD §4 Night 2, §6.2, §10, §13): where the
 * town's mail stopped in August 1986 and where Night 2's broadcast finds Vikram. A 1960s Posts &
 * Telegraphs building in cream lime-wash with a red band under flat RCC roofs: the two-storey
 * **office** (the public hall below, its grilled counter across it; the manual telephone
 * exchange above, up an outside flight on the east wall), the single-storey **sorting wing**
 * behind it (the pigeonholes, the sorting table and the heap of mail bags addressed to *Aadhi
 * Raat ki Chitthiyan*, never sent on) and the **postmaster's room** against its west wall (his
 * desk and phone, a steel almirah to hide in). Upstairs the cord switchboard under
 * its green-shaded lamp, the one light still on: ten labelled jacks (Night 2's puzzle), the
 * operator's headset, the relay rack, a desk with a rotary phone.
 * Outside, a red pillar box and the postman's bicycle with his bag.
 *
 * **Frame:** the POI isn't turned: local = world − (70, 40), +x east, +z north, y over the pad
 * (+1.5 m). `road:haveli-drive` starts at the origin and leaves ENE along (0.91, 0.41), 2 m wide
 * with 1.5 m shoulders; everything stands north of that line, the nearest point (the flight's
 * foot, (0.12, 5.4)) 4.9 m from its centreline, and within 21 m of the origin (the pad is 22 m).
 * Every building stands at yaw 180 (fronts south, toward the drive and the bazaar), so a wall's
 * `x` runs from its west end on the front, its east end on the back, its south end on the left
 * (east) side and its north end on the right (west) side. Neighbouring buildings stand with their
 * walls' outside faces together (no coplanar faces); each doorway between them is a framed,
 * leafless doorway in one wall, a frameless opening 0.2 m wider in the other and a stone sill
 * across both (the dhaba's way, without the leaf). Rooms (one per enterable storey): the hall `office-0`, the exchange `office-1`, the
 * sorting room `sorting-0`, the postmaster's room `postmaster-0`; all `room` reverb. Draws are
 * tight in town (the chowk sees the post office, the Talkies and the bus stand at once), so the
 * shell keeps to three kit slots (paint, concrete, wood: no glass, no bars, no stone plinth), the
 * front door is the only leaf (the exchange's doorway and those between the buildings stand
 * open), the counter is props (no interior kit at all), every prop inside is filed under `wood`
 * and every one outside under `paint` (`scripts/blender/props-post.py`: the phone, the almirah and
 * the bicycle are the library's, refiled; the switchboard's bulb is plain glass, P16.4's merge),
 * and the lamp is shadowless.
 */

type V3 = [number, number, number];

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

// ── The office's frame ───────────────────────────────────────────────────────────────────────
// Footprints (wall centrelines): the office x −13…−1, z 5…12; the sorting wing x −11…−3,
// z 12.23…17.23; the postmaster's room x −17.23…−13.23, z 8…12.
/** The exchange's floor (the office's ground storey is 3.4 m floor to floor). */
const UP = 3.4;

/**
 * The switchboard against the exchange's west wall, facing east: its jack panel's face (the
 * prop's local z = 0) on x = BOARD.x, centred on z = BOARD.z. Columns and rows are the prop's
 * (`scripts/blender/props-post.py`: `COLUMNS`, `ROWS`, `JACK_PROUD`), so a jack at the prop's
 * (cx, row) stands at POI (BOARD.x + proud, UP + row, BOARD.z − cx).
 */
const BOARD = { x: -12.485, z: 8.5 } as const;
const COLUMNS = [-0.6, -0.3, 0, 0.3, 0.6] as const;
const ROWS = [1.45, 0.95] as const;
const JACK_FACE_M = 0.02;
const atBoard = (cx: number, y: number, out = 0): V3 => [
  r4(BOARD.x + out),
  r4(UP + y),
  r4(BOARD.z - cx),
];

/** The jack field left to right as the operator sees it, upper row first (GDD §4 Night 2). */
const JACKS: readonly (readonly [number, readonly string[]])[] = [
  [1, ['जन वाणी', 'केंद्र']],
  [7, ['राजमहल', 'टॉकीज़']],
  [14, ['स्वास्थ्य', 'केंद्र']],
  [17, ['रावत', 'हवेली']],
  [23, ['भोला', 'ढाबा']],
  [31, ['बिष्ट', 'रेडियो']],
  [36, ['छात्रावास']],
  [42, ['पुलिस', 'चौकी']],
  [45, ['बस', 'अड्डा']],
  [52, ['पटवारी']],
];
const jackAt = (i: number): { cx: number; row: number } => ({
  cx: COLUMNS[i % 5] ?? 0,
  row: ROWS[Math.floor(i / 5)] ?? 0,
});

/**
 * The public counter across the hall: three 3.5 m runs (`mdl/post-counter-01`) from the east
 * wall, their fronts south, centred on z = COUNTER.z; the staff's way round at the west end. Each
 * run's grille is at its middle (COUNTER.grilles); its public ledge's top is at 0.95 m, z 7.7 to
 * 7.965; the board over a grille hangs on its fascia (z 7.965).
 */
const COUNTER = { z: 8, grilles: [-2.865, -6.365, -9.865] } as const;

const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  ...extra,
});
/**
 * Windows: wooden leaves, open or shut, no glass and no bars (each would be a kit slot of its own,
 * a draw and its shadow passes: the counter's grille is a prop's brass instead).
 */
const leaves = (x: number, shutters: 'open' | 'closed', extra: Record<string, unknown> = {}) =>
  window(x, { shutters, glass: false, ...extra });
/** A ground-floor window of the office: 1.2 m, a chhajja over it. */
const officeWindow = (x: number, shutters: 'open' | 'closed') =>
  leaves(x, shutters, { width: 1.2, awning: true });
const shut = (x: number, extra: Record<string, unknown> = {}) => leaves(x, 'closed', extra);

/** Cream lime-wash with the red band (P&T colours). */
const CREAM = '#d8c28e';
const RED = '#8a2a1e';

/**
 * A red band 0.25 m tall standing 4 cm proud of a wall's outside face, from `a` to `b` along it
 * (the face's other coordinate is `at`), its foot at `y`.
 */
function band(
  id: string,
  face: 'south' | 'north' | 'east' | 'west',
  at: number,
  a: number,
  b: number,
  y: number,
) {
  const t = 0.04;
  const spec = {
    kind: 'wall' as const,
    width: r4(b - a),
    height: 0.25,
    thickness: t,
    plinth: false,
  };
  const paint = { color: RED, peel: 0.3 };
  // The wall frame runs +x from its start, outside −z: turned so −z points out of the face.
  switch (face) {
    case 'south':
      return { id, spec, paint, position: [a, y, r4(at - t / 2)] as V3, yawDeg: 0 };
    case 'north':
      return { id, spec, paint, position: [b, y, r4(at + t / 2)] as V3, yawDeg: 180 };
    case 'east':
      return { id, spec, paint, position: [r4(at + t / 2), y, a] as V3, yawDeg: -90 };
    case 'west':
      return { id, spec, paint, position: [r4(at - t / 2), y, b] as V3, yawDeg: 90 };
  }
}

/** The posts carrying the stair landing. */
const pier = (id: string, z: number) => ({
  id,
  // A 0.2 m square concrete post as a short wall (a kit pillar's stone base would add a slot).
  spec: {
    kind: 'wall' as const,
    width: 0.2,
    height: UP - 0.15,
    thickness: 0.2,
    plinth: false,
    outside: 'concrete' as const,
    inside: 'concrete' as const,
  },
  position: [-0.1, 0, z] as V3,
});

/** A label over a jack: Devanagari over the number, on a black enamel plate. */
const label = (i: number) => {
  const [n, words] = JACKS[i] ?? [0, []];
  const { cx, row } = jackAt(i);
  const share = words.length > 1 ? 0.3 : 0.4;
  return {
    id: `label-${n}`,
    kind: 'board' as const,
    position: atBoard(cx, row + 0.205),
    yawDeg: 90,
    sizeM: [0.29, 0.33] as [number, number],
    paint: '#1f1b17',
    lines: [
      ...words.map((text) => ({ text, size: share })),
      { text: `${n}`, size: words.length > 1 ? 0.28 : 0.34 },
    ],
    interior: true,
  };
};

export const POST_EXCHANGE_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:post-exchange',
  poi: 'poi:post-exchange',
  buildings: [
    {
      // The office: the public hall below, the exchange above; 12 × 7 m.
      id: 'office',
      position: [-1, 0, 12],
      yawDeg: 180,
      footprint: [12, 7],
      storeys: [
        {
          height: UP,
          enterable: true,
          reverb: 'room',
          plinth: false,
          openings: {
            // South (x from the west end, X = x − 13): windows either side of the front door.
            front: [
              officeWindow(1, 'closed'),
              officeWindow(3.4, 'open'),
              {
                kind: 'door',
                x: 6.5,
                width: 1.1,
                awning: true,
                door: { id: 'post-office', state: 'closed', hinge: 'left' },
              },
              officeWindow(8.6, 'open'),
              officeWindow(10.2, 'closed'),
            ],
            // North (x from the east end, X = −1 − x): the leafless way into the sorting wing,
            // windows either side of the wing.
            back: [
              shut(0.5),
              { kind: 'door', x: 3.5, width: 1.1, frame: false, door: { state: 'none' } },
              shut(10.5),
            ],
            // West (x from the north end, Z = 12 − x): the leafless way into the postmaster's
            // room off the staff side; a window on the public side.
            right: [
              { kind: 'door', x: 1, width: 1.1, frame: false, door: { state: 'none' } },
              leaves(5.1, 'open'),
            ],
            // East (x from the south end, Z = 5 + x): under the landing, past the flight.
            left: [shut(5.7, { width: 0.9 })],
          },
        },
        {
          // The exchange.
          height: 3.2,
          enterable: true,
          floor: 'wood',
          reverb: 'room',
          openings: {
            front: [
              leaves(1, 'closed', { awning: true }),
              leaves(3.6, 'open', { awning: true }),
              leaves(6, 'open', { awning: true }),
              leaves(8.4, 'closed', { awning: true }),
              leaves(10.6, 'open', { awning: true }),
            ],
            back: [shut(1), shut(4), shut(7), shut(10)],
            // West: none behind the board (Z 7.7…9.3).
            right: [shut(0.6), shut(5.4)],
            // East: two windows, the door at the top of the flight.
            left: [
              leaves(1, 'open'),
              leaves(3, 'closed'),
              // The exchange's doorway at the landing: its leaf long gone (a leaf is a draw and its
              // shadow passes).
              { kind: 'door', x: 5.7, width: 0.9, door: { state: 'none' } },
            ],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.6 },
      paint: { color: CREAM, peel: 0.35, inside: '#d6d0bc' },
      // Up the east wall from its south end to the landing before the exchange's door.
      stairs: [{ storey: 0, edge: 'left', x: 0.4, climbs: 'left' }],
    },
    {
      // The sorting wing behind the hall: 8 × 5 m.
      id: 'sorting',
      position: [-3, 0, 17.23],
      yawDeg: 180,
      footprint: [8, 5],
      storeys: [
        {
          height: UP,
          enterable: true,
          reverb: 'room',
          plinth: false,
          openings: {
            // South (X = x − 11): the door from the hall.
            front: [{ kind: 'door', x: 5.5, width: 0.9, door: { state: 'none' } }],
            // North (X = −3 − x): either side of the pigeonholes.
            back: [shut(1.5), shut(5.5)],
            left: [leaves(2, 'open')],
            right: [shut(2)],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.5 },
      paint: { color: CREAM, peel: 0.45, inside: '#cfc9b4' },
    },
    {
      // The postmaster's room against the office's west wall: 4 × 4 m.
      id: 'postmaster',
      position: [-13.23, 0, 12],
      yawDeg: 180,
      footprint: [4, 4],
      storeys: [
        {
          height: 3.2,
          enterable: true,
          reverb: 'room',
          plinth: false,
          openings: {
            front: [leaves(1.5, 'open')],
            right: [shut(1.5)],
            // East (Z = 8 + x): the door from the staff side.
            left: [{ kind: 'door', x: 2, width: 0.9, door: { state: 'none' } }],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.4 },
      paint: { color: CREAM, peel: 0.4, inside: '#d3ccb6' },
    },
  ],
  pieces: [
    // Stone sills across the two walls' depth in each doorway between buildings.
    {
      id: 'sill-sorting',
      spec: { kind: 'slab', width: 1.1, depth: 0.46, thickness: 0.1 },
      position: [-5.6, 0.05, 11.885],
    },
    {
      id: 'sill-postmaster',
      spec: { kind: 'slab', width: 0.46, depth: 1.1, thickness: 0.1 },
      position: [-13.345, 0.05, 9.9],
    },
    // The landing at the flight's top before the exchange's door, on two pillars.
    {
      id: 'landing',
      spec: { kind: 'slab', width: 1, depth: 1.4, outdoor: true },
      position: [-0.885, UP, 10.5],
    },
    pier('landing-pier-south', 10.62),
    pier('landing-pier-north', 11.78),
    // The red band: round the office at the exchange's floor, round the one-storey blocks under
    // their roofs (east of the office split round the exchange's door).
    band('band-office-south', 'south', 4.885, -13.155, -0.845, 3.45),
    band('band-office-north', 'north', 12.115, -13.155, -0.845, 3.45),
    band('band-office-west', 'west', -13.115, 4.885, 12.115, 3.45),
    band('band-office-east-south', 'east', -0.885, 4.885, 10.6, 3.45),
    band('band-office-east-north', 'east', -0.885, 11.7, 12.115, 3.45),
    band('band-sorting-north', 'north', 17.345, -11.155, -2.845, 3.1),
    band('band-sorting-east', 'east', -2.885, 12.115, 17.345, 3.1),
    band('band-sorting-west', 'west', -11.115, 12.115, 17.345, 3.1),
    band('band-postmaster-south', 'south', 7.885, -17.385, -13.345, 2.9),
    band('band-postmaster-west', 'west', -17.345, 7.885, 12.115, 2.9),
    band('band-postmaster-north', 'north', 12.115, -17.385, -13.345, 2.9),
  ],
  props: [
    // ── Outside ──
    // By the flight's foot where the drive starts (4.2 m off its centreline, outside the
    // shoulder): the pillar box, and the postman's bicycle under the landing against the east
    // wall. On the east side, the merged outside props stay out of view from inside (the
    // exchange looks west): two draws fewer there.
    { id: 'post-box', asset: 'mdl/post-box-01', position: [0.9, 0, 5], yawDeg: 180 },
    { id: 'bicycle', asset: 'mdl/bicycle-post-01', position: [-0.58, 0, 11] },
    // The postman's bag on its carrier (the bicycle's (0, 0.795, −0.52)).
    {
      id: 'mail-bag',
      asset: 'mdl/mail-bag-01',
      position: [-0.58, 0.795, 10.48],
      collider: 'none',
    },
    // ── The public hall ──
    { asset: 'mdl/bench-wood-01', position: [-10.6, 0.02, 5.4] },
    { asset: 'mdl/bench-wood-01', position: [-2.6, 0.02, 5.4] },
    { asset: 'mdl/bench-wood-01', position: [-12.5, 0.02, 6.4], yawDeg: 90 },
    // The counter, its grilles; behind it a clerk's desk and stool at each grille, the parcel
    // scale on the middle one.
    ...COUNTER.grilles.map((x, i) => ({
      id: `counter-${i + 1}`,
      asset: 'mdl/post-counter-01',
      position: [x, 0.02, COUNTER.z] as V3,
      yawDeg: 180,
    })),
    ...COUNTER.grilles.map((x) => ({
      asset: 'mdl/table-wood-01',
      position: [x, 0.02, 8.95] as V3,
    })),
    { asset: 'mdl/stool-wood-01', position: [-2.95, 0.02, 9.7], yawDeg: 10 },
    { asset: 'mdl/stool-wood-01', position: [-9.8, 0.02, 9.75], yawDeg: -15 },
    {
      id: 'parcel-scale',
      asset: 'mdl/parcel-scale-01',
      position: [-6.6, 0.77, 8.9],
      collider: 'none',
    },
    { asset: 'mdl/shelf-wood-01', position: [-9, 0.02, 11.7], yawDeg: 180 },
    // ── The sorting room ──
    { id: 'pigeonholes', asset: 'mdl/pigeonholes-01', position: [-7, 0.02, 16.82], yawDeg: 180 },
    // The heap, its spilt letters toward the door.
    {
      id: 'letter-sacks',
      asset: 'mdl/letter-sacks-01',
      position: [-7.2, 0.02, 14.9],
      yawDeg: 180,
      box: { center: [0, 0.28, 0.05], half: [0.85, 0.28, 0.6] },
    },
    // The sorting table along the west wall, end to end, stools at it.
    { asset: 'mdl/table-wood-01', position: [-10.4, 0.02, 13.6], yawDeg: 90 },
    { asset: 'mdl/table-wood-01', position: [-10.4, 0.02, 14.8], yawDeg: 90 },
    { asset: 'mdl/stool-wood-01', position: [-9.6, 0.02, 14], yawDeg: 8 },
    { asset: 'mdl/stool-wood-01', position: [-9.65, 0.02, 15.2], yawDeg: -12 },
    // ── The postmaster's room ──
    { id: 'desk', asset: 'mdl/table-wood-01', position: [-15.25, 0.02, 8.6] },
    {
      id: 'phone-postmaster',
      asset: 'mdl/phone-desk-01',
      position: [-14.85, 0.77, 8.55],
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: [-15.2, 0.02, 9.3], yawDeg: 5 },
    { id: 'almirah', asset: 'mdl/almirah-post-01', position: [-15.7, 0.02, 11.62], yawDeg: 180 },
    // ── The exchange ──
    // The switchboard against the west wall; its shelf collides apart (`colliders`), so the
    // jacks over it stay in the use ray's sight.
    {
      id: 'switchboard',
      asset: 'mdl/switchboard-01',
      position: [BOARD.x, UP, BOARD.z],
      yawDeg: 90,
      box: { center: [0, 1.02, -0.18], half: [0.8, 1.02, 0.18] },
    },
    { id: 'operator-stool', asset: 'mdl/stool-wood-01', position: [-11.75, UP, 7.75], yawDeg: 4 },
    { id: 'relay-rack', asset: 'mdl/relay-rack-01', position: [-4, UP, 11.665], yawDeg: 180 },
    { asset: 'mdl/table-wood-01', position: [-8, UP, 5.6] },
    {
      id: 'phone-exchange',
      asset: 'mdl/phone-desk-01',
      position: [-7.7, r4(UP + 0.77), 5.55],
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: [-8, UP, 6.3], yawDeg: -10 },
  ].map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    // The green-shaded lamp over the board: the one light on (GDD §13, the exchange's glow). A
    // `lantern` for its preset's lack of a shadow map (a shadowed bulb cost ~40 draws on High in
    // the exchange): green, dim, a little unsteady over the switchboard.
    {
      id: 'board-lamp',
      kind: 'lantern',
      position: atBoard(0, 2.18, 0.32),
      color: '#5ee08a',
      intensity: 14,
      rangeM: 4.5,
      flicker: 0.15,
    },
  ],
  markers: {
    // Before the front door, facing it.
    entrance: { position: [-5.95, 0, 3.6], yawDeg: 180 },
    // The public side of the middle grille.
    counter: { position: [COUNTER.grilles[1], 0.02, 7.15], yawDeg: 180 },
    // Inside the sorting room's door, facing the heap.
    sorting: { position: [-5, 0.02, 13.4], yawDeg: 124 },
    postmaster: { position: [-14.4, 0.02, 10.6], yawDeg: 23 },
    // Inside the exchange's door, facing the board across the room.
    exchange: { position: [-1.9, UP, 11.15], yawDeg: 90 },
    // At the board, an arm's length from the panel (the shelf's edge 0.38 m out), facing it.
    switchboard: { position: [-11.73, UP, 8.55], yawDeg: 90 },
    // The middle of the exchange, where Night 2's broadcast finds him.
    broadcast: { position: [-6.5, UP, 8.5], yawDeg: 90 },
    // Resting spots: the counter's ledge, the sorting table, the postmaster's desk, the
    // exchange's desk.
    'collectible-1': { position: [-4.6, 0.97, 7.83], yawDeg: 20 },
    'collectible-2': { position: [-10.4, 0.77, 14.6], yawDeg: 80 },
    'collectible-3': { position: [-15.6, 0.77, 8.75], yawDeg: -10 },
    'collectible-4': { position: [-8.4, r4(UP + 0.77), 5.7], yawDeg: 15 },
  },
  // P16.7: the exchange operator's letter (tale 6) and a mother's on the sorting table, a child's
  // on the counter, the postmaster's register of the mail he held back on his desk.
  items: [
    {
      id: 'operator-letter',
      document: 'doc:operator-letter',
      position: [-10.4, 0.77, 14.6],
      yawDeg: 80,
    },
    {
      id: 'letter-mother',
      document: 'doc:letter-mother',
      position: [-10.05, 0.77, 14.2],
      yawDeg: 60,
    },
    { id: 'letter-pinki', document: 'doc:letter-pinki', position: [-4.6, 0.97, 7.83], yawDeg: 20 },
    {
      id: 'postmaster-register',
      document: 'doc:postmaster-register',
      position: [-15.6, 0.77, 8.75],
      yawDeg: -10,
    },
  ],
  hideSpots: [{ id: 'almirah', kind: 'almirah', position: [-15.7, 0.02, 11.62], yawDeg: 180 }],
  interactables: [
    // Each jack's face: 0.3 m apart along a row, rows 0.5 m apart.
    ...JACKS.map(([n], i) => {
      const { cx, row } = jackAt(i);
      return { id: `jack-${n}`, kind: 'jack', position: atBoard(cx, row, JACK_FACE_M), yawDeg: 90 };
    }),
    // The headset on its hook at the board's left (the prop's (−0.86, 1.49, 0.05)).
    { id: 'headset', kind: 'headset', position: atBoard(-0.86, 1.49, 0.05), yawDeg: 90 },
    { id: 'phone-1', kind: 'phone', position: [-7.7, r4(UP + 0.84), 5.55] },
    { id: 'phone-2', kind: 'phone', position: [-14.85, 0.84, 8.55] },
    { id: 'sacks', kind: 'sacks', position: [-7.2, 0.5, 14.9], yawDeg: 180 },
  ],
  colliders: [
    // The switchboard's keyshelf and the cabinet under it.
    { center: atBoard(0, 0.39, 0.19), half: [0.19, 0.39, 0.8], surface: 'wood' },
  ],
  decals: [
    // ── Outside ──
    {
      id: 'board-post-office',
      kind: 'board',
      position: [-5.95, 2.84, 4.885],
      yawDeg: 180,
      sizeM: [3.4, 0.72],
      paint: '#8e1b17',
      lines: [
        { text: 'डाकघर · POST OFFICE', size: 0.46 },
        { text: 'कालाघाट 263 619', size: 0.3 },
      ],
    },
    {
      id: 'board-exchange',
      kind: 'board',
      position: [-7, 6.05, 4.885],
      yawDeg: 180,
      sizeM: [5.2, 0.6],
      paint: '#8e1b17',
      lines: [
        { text: 'टेलीफोन केंद्र · TELEPHONE EXCHANGE', size: 0.48 },
        { text: 'डाक एवं तार विभाग', size: 0.3 },
      ],
    },
    // ── The public hall ──
    {
      id: 'notice-rates',
      kind: 'board',
      position: [-1.115, 1.65, 6.5],
      yawDeg: -90,
      sizeM: [0.95, 1.15],
      paint: '#2b3a2f',
      lines: [
        { text: 'डाक दरें · 1986', size: 0.18 },
        { text: 'पोस्टकार्ड 15 पैसे', size: 0.14 },
        { text: 'अंतर्देशीय पत्र 35 पैसे', size: 0.14 },
        { text: 'लिफ़ाफ़ा 50 पैसे', size: 0.14 },
        { text: 'कार्यालय समय 10 से 5', size: 0.12 },
      ],
      interior: true,
    },
    // On the counter's fascia over each grille.
    ...(
      [
        ['टिकट · पोस्टकार्ड', 'STAMPS · POSTCARDS'],
        ['रजिस्ट्री · मनीऑर्डर', 'REGISTRY · MONEY ORDER'],
        ['तार · बचत खाता', 'TELEGRAMS · SAVINGS'],
      ] as const
    ).map(([hi, en], i) => ({
      id: `counter-${i + 1}`,
      kind: 'board' as const,
      position: [COUNTER.grilles[i] ?? 0, 2.37, 7.965] as V3,
      yawDeg: 180,
      sizeM: [1.15, 0.26] as [number, number],
      paint: '#e4d9bb',
      lines: [
        { text: hi, size: 0.5 },
        { text: en, size: 0.28 },
      ],
      interior: true,
    })),
    {
      id: 'calendar-1986',
      kind: 'calendar',
      position: [-12.885, 1.75, 7.35],
      yawDeg: 90,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lotus',
      month: '1986-08',
      lines: [{ text: 'तिवारी मिष्ठान्न भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'plate-postmaster',
      kind: 'board',
      position: [-12.885, 1.95, 11.45],
      yawDeg: 90,
      sizeM: [0.42, 0.14],
      paint: '#e4d9bb',
      lines: [{ text: 'पोस्टमास्टर', size: 0.8 }],
      interior: true,
    },
    // ── The switchboard's labels, over the jacks ──
    ...JACKS.map((_, i) => label(i)),
  ],
});

/** Whether a POI point is inside the office, the sorting wing or the postmaster's room. */
function isInside(p: readonly number[]): boolean {
  const x = p[0] ?? 0;
  const z = p[2] ?? 0;
  const within = (x0: number, z0: number, x1: number, z1: number) =>
    x > x0 && x < x1 && z > z0 && z < z1;
  return within(-13, 5, -1, 12) || within(-11, 12.23, -3, 17.23) || within(-17.23, 8, -13.23, 12);
}
