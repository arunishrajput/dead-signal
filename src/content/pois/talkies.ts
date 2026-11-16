import { KIT } from '../buildings/kit';
import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Rajmahal Talkies (P16.2; GDD §4 Nights 1–2, §6.2, §10, §13): Kalaghat's single-screen cinema,
 * built in the 1960s and shut since the night in August 1986, the last show's reel still on the
 * projector. A pink lime-washed front block under a stepped parapet with the painted name board,
 * the show times and the 1986 posters; inside it the lobby (a snack counter, a bench, the booking
 * office behind its ticket window: a desk with the phone, a steel almirah, a calendar at August
 * 1986), and upstairs, up an outside flight on its south wall, the projection room: the carbon-arc
 * projector at its port with the reel still on it, film cans on a shelf, the rewinding bench with
 * a hurricane lantern still burning. Behind, through a creaking door, the auditorium: 9 rows of
 * wooden folding seats facing the screen on a low stage under a torn curtain, and two raised rows
 * at the back (the "balcony", 5/-), a transistor left on the back row's middle seat. Dead lights
 * everywhere but the lantern; the torch does the rest.
 *
 * **Frame:** the POI isn't turned, so local = world − (−60, 30): +x east, +z north, y over the
 * +1 m pad. `road:phc-lane` comes in from the west-north-west to the centre (its centreline
 * z ≈ −0.25 x): everything stands south of it (the hall's north wall at z −5, 2 m and more off
 * the carriageway), the front east toward the chowk, and the centre (the `?spawn=talkies` point)
 * stays clear. Both buildings stand at yaw 90 (fronts +x, rooms square on): a building's own x
 * (its width) runs along −z and its own z (its depth) along +x, so the lobby's walls are, from
 * outside, front = east (x from its south end), back = west (x from its north end), left = north
 * (x from its east end), right = south (x from its west end). The lobby's back wall stands with
 * its outside face against the auditorium's front wall (x 3.115); the doorway and the two
 * projection ports go through both, on the hall's axis z −11. Rooms: `lobby-0` (the lobby and
 * the booking office), `lobby-1` (the projection room), `auditorium-0` (`hall`). Prices are
 * written `5/-`, as in 1986 (the ₹ sign is from 2010). Films and studios are fictional.
 */

type V3 = [number, number, number];

/** The auditorium's and the lobby's corners and sizes (POI space). */
const HALL = { x0: -15, x1: 3, z0: -17, z1: -5, height: 7.5 } as const;
const LOBBY = { x0: 3.23, x1: 9.23, z0: -17, z1: -5, ground: 3.6, upper: 3 } as const;
/** The hall's axis (screen, aisle, projector) and its inner faces. */
const AXIS_Z = -11;
const T = KIT.dims.wallM / 2;
/** The projection room's floor. */
const UP = LOBBY.ground;
/** Floor finishes: the ground floor's slab top, the stage, the raised back rows. */
const FLOOR = 0.02;
const STAGE = { x1: -12, top: 0.62 } as const;
const BALCONY = { x0: -0.4, x1: 1.9, z0: -15.9, z1: -6.1, top: 0.47 } as const;

/** Stall rows (the seats' row centres, x) and the two raised rows; blocks (z centres). */
const STALLS = [-8.5, -7.6, -6.7, -5.8, -4.9, -4, -3.1, -2.2, -1.3] as const;
const BALCONY_ROWS = [0.25, 1.2] as const;
const BLOCKS = [-14.85, -12.75, -9.25, -7.15] as const;

const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  ...extra,
});
/** A high ventilator in the hall's side walls, its leaves shut. */
const vent = (x: number) => window(x, { sill: 5.2, height: 0.9, shutters: 'closed', glass: false });
/**
 * A projection port: a small open hole, the same height through both walls (the kit's pane is
 * opaque, and the screen must show through it).
 */
const port = (x: number, width: number, sill: number) =>
  window(x, { width, sill, height: 0.4, frame: false, glass: false });

/** A free wall standing on the lobby's front parapet, facing east (the stepped parapet). */
const PARAPET_TOP = LOBBY.ground + LOBBY.upper + KIT.dims.slabM + 0.6;
const step = (id: string, z: number, width: number, height: number) => ({
  id,
  spec: {
    kind: 'wall' as const,
    width,
    height,
    thickness: KIT.dims.parapet.thicknessM,
    plinth: false,
  },
  position: [LOBBY.x1 + T - KIT.dims.parapet.thicknessM / 2, PARAPET_TOP, z] as V3,
  yawDeg: -90,
  paint: { color: KIT.palette.pink, peel: 0.35 },
});

/** A 1986 film poster (fictional films and studios). */
const poster = (
  id: string,
  position: V3,
  yawDeg: number,
  paint: string,
  art: 'moon' | 'rose' | 'sun' | 'lotus' | 'lamp',
  lines: readonly (readonly [string, number])[],
  interior = false,
  sizeM: [number, number] = [0.7, 1],
) => ({
  id,
  kind: 'poster' as const,
  position,
  yawDeg,
  sizeM,
  paint,
  art,
  lines: lines.map(([text, size]) => ({ text, size })),
  interior,
});

/** Every seat row: the seat props' origins (their fronts face the screen, −x). */
const SEAT_ROWS: readonly { readonly x: number; readonly y: number }[] = [
  ...STALLS.map((x) => ({ x, y: FLOOR })),
  ...BALCONY_ROWS.map((x) => ({ x, y: BALCONY.top })),
];

/** The back row's middle seat (beside the centre aisle, north block), where the transistor is. */
const BACK_ROW_SEAT: V3 = [1.16, BALCONY.top, -10.03];

export const TALKIES_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:talkies',
  poi: 'poi:talkies',
  buildings: [
    {
      // The auditorium: 12 × 18 m, one tall storey under rusted tin, the screen end west.
      id: 'auditorium',
      position: [HALL.x0, 0, HALL.z1],
      yawDeg: 90,
      footprint: [12, 18],
      storeys: [
        {
          height: HALL.height,
          enterable: true,
          reverb: 'hall',
          // Rendered to the ground (no stone band): the kit's masonry slot is a draw call in
          // every pass from the chowk (P16.2's budget).
          plinth: false,
          openings: {
            // East, against the lobby (x from the south end, z = −17 + x): the door from the
            // lobby on the north side, the two ports on the axis, 4.7 m up.
            front: [
              port(5.75, 0.5, 4.7),
              port(7, 0.4, 4.7),
              {
                kind: 'door',
                x: 8.5,
                width: 1.4,
                door: { id: 'auditorium', state: 'closed', hinge: 'left', creak: 1 },
              },
            ],
            // North (x from the east end): high vents, shut.
            left: [vent(2.5), vent(7.5), vent(12.5)],
            // South (x from the west end): the exit door by the stage, high vents.
            right: [
              {
                kind: 'door',
                x: 3.4,
                width: 1,
                door: { id: 'exit', state: 'closed', hinge: 'right', creak: 0.8 },
              },
              vent(6.5),
              vent(11.5),
              vent(15.5),
            ],
          },
        },
      ],
      // The ridge runs east–west, the length of the hall; the west gable end shows to the forest.
      roof: { style: 'tin', shape: 'gable', eaves: 'left' },
      // Inside, the walls were painted dark so the screen's light didn't bounce back.
      paint: { color: '#d3ccbb', peel: 0.4, inside: '#463c34' },
    },
    {
      // The front block: the lobby and the booking office below, the projection room above.
      id: 'lobby',
      position: [LOBBY.x0, 0, LOBBY.z1],
      yawDeg: 90,
      footprint: [12, 6],
      storeys: [
        {
          height: LOBBY.ground,
          enterable: true,
          reverb: 'room',
          plinth: false,
          openings: {
            // East, the facade (x from the south end, z = −17 + x): the booking office's ticket
            // window (its leaves folded back, no glass), the entrance under a chhajja, a shut
            // window. No iron bars anywhere: the kit's metal slot would be a draw call of its own.
            front: [
              window(1, { width: 0.9, sill: 1, height: 0.8, shutters: 'open', glass: false }),
              {
                kind: 'door',
                x: 5.3,
                width: 1.4,
                awning: true,
                door: { id: 'entrance', state: 'closed', hinge: 'left', creak: 1 },
              },
              window(10.1, { width: 0.9, sill: 1, shutters: 'closed', glass: false }),
            ],
            // West, against the hall (x from the north end, z = −5 − x): a frameless doorway
            // 0.1 m wider each side than the hall's door behind it.
            back: [{ kind: 'door', x: 2, width: 1.6, frame: false, door: { state: 'none' } }],
            // North (x from the east end): over the snack counter's corner.
            left: [window(3, { shutters: 'closed', glass: false })],
          },
          // The booking office in the south-east corner (z −17 … −14, x 5.23 … 9.23).
          partitions: [
            {
              from: [9, 2],
              to: [9, 6],
              openings: [
                {
                  kind: 'door',
                  x: 0.3,
                  width: 0.9,
                  door: { id: 'booking', state: 'closed', hinge: 'right', creak: 1 },
                },
              ],
            },
            { from: [9, 2], to: [12, 2] },
          ],
        },
        {
          height: LOBBY.upper,
          enterable: true,
          reverb: 'room',
          openings: {
            // West: the projector's port on the axis and the projectionist's viewing port.
            back: [port(4.6, 0.4, 1.1), port(5.75, 0.5, 1.1)],
            // South: the door at the top of the outside flight (its west end).
            right: [
              {
                kind: 'door',
                x: 0.25,
                width: 0.9,
                door: { id: 'projection', state: 'closed', hinge: 'left', creak: 1 },
              },
            ],
            front: [
              window(2, { sill: 1, height: 0.9, shutters: 'closed', glass: false }),
              window(9, { sill: 1, height: 0.9, shutters: 'closed', glass: false }),
            ],
            // North (x from the east end): clear of the film-can rack and the reel chart.
            left: [window(0.6, { sill: 1, height: 0.9, shutters: 'closed', glass: false })],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.6 },
      paint: { color: KIT.palette.pink, peel: 0.35, inside: '#c4b59b' },
      // Up the south wall from the facade end, climbing west to the projection room's door.
      stairs: [{ storey: 0, edge: 'right', x: 5.8, climbs: 'right' }],
    },
  ],
  pieces: [
    // The stepped parapet over the facade: a raised middle panel for the name board, a step
    // either side.
    step('parapet-middle', -13.5, 5, 1.9),
    step('parapet-south', -15, 1.5, 0.95),
    step('parapet-north', -8.5, 1.5, 0.95),
    // The forecourt's concrete apron before the facade.
    {
      id: 'forecourt',
      spec: { kind: 'slab', width: 4.5, depth: 12.8, thickness: 0.3, outdoor: true },
      position: [LOBBY.x1 + T, 0.1, -17.4],
    },
    // A stone sill across the two walls' depth between the lobby's doorway and the hall's door.
    {
      id: 'sill',
      spec: { kind: 'slab', width: 0.23, depth: 1.6, thickness: 0.1 },
      position: [HALL.x1, 0.05, -8.6],
    },
    // The stage across the screen end (0.6 m), its steps on the south side.
    {
      id: 'stage',
      spec: { kind: 'slab', width: 2.885, depth: 11.77, thickness: 0.6, top: 'wood' },
      position: [HALL.x0 + T, STAGE.top, HALL.z0 + T],
      interior: true,
    },
    {
      id: 'stage-steps',
      spec: { kind: 'stairs', width: 1, rise: 0.6, run: 0.9, slot: 'wood' },
      position: [STAGE.x1 + 0.9, FLOOR, -15.6],
      yawDeg: -90,
      interior: true,
    },
    // The screen: a white-washed panel on the west wall over the stage, facing the seats.
    {
      id: 'screen',
      spec: { kind: 'wall', width: 7, height: 3.4, thickness: 0.06, plinth: false },
      position: [HALL.x0 + T + 0.3, 1.5, AXIS_Z - 3.5],
      yawDeg: -90,
      paint: { color: '#d8d5c9', peel: 0.25, inside: '#cdc9bb' },
      interior: true,
    },
    // The "balcony": two raised rows at the back on a wooden dais, steps up the centre aisle.
    {
      id: 'balcony',
      spec: {
        kind: 'slab',
        width: BALCONY.x1 - BALCONY.x0,
        depth: BALCONY.z1 - BALCONY.z0,
        thickness: 0.45,
        top: 'wood',
      },
      position: [BALCONY.x0, BALCONY.top, BALCONY.z0],
      interior: true,
    },
    {
      id: 'balcony-steps',
      spec: { kind: 'stairs', width: 1.4, rise: 0.45, run: 0.6, slot: 'wood' },
      position: [BALCONY.x0 - 0.6, FLOOR, AXIS_Z + 0.7],
      yawDeg: 90,
      interior: true,
    },
  ],
  props: [
    // ── The auditorium ──
    // Four seat rows (8 seats) a row, a centre aisle on the axis and side aisles.
    ...SEAT_ROWS.flatMap(({ x, y }) =>
      BLOCKS.map((z) => ({
        asset: 'mdl/cinema-seats-01',
        position: [x, y, z] as V3,
        yawDeg: -90,
      })),
    ),
    {
      id: 'transistor',
      asset: 'mdl/radio-transistor-01',
      position: [BACK_ROW_SEAT[0], BACK_ROW_SEAT[1] + 0.45, BACK_ROW_SEAT[2]],
      yawDeg: -80,
      collider: 'none',
    },
    // The curtain hangs from its pelmet over the screen (the model hangs from its origin).
    {
      id: 'curtain',
      asset: 'mdl/screen-curtain-01',
      position: [-14.2, 5.6, AXIS_Z],
      yawDeg: 90,
      collider: 'none',
    },
    // ── The lobby ──
    // The snack counter in the north corner, a rack of glasses behind it; a bench by the door.
    { id: 'snack-counter', asset: 'mdl/tea-counter-01', position: [7, FLOOR, -6.3], yawDeg: 180 },
    {
      asset: 'mdl/glass-tray-01',
      position: [7.35, 0.92, -6.35],
      yawDeg: 170,
      collider: 'none',
    },
    { asset: 'mdl/shelf-wood-01', position: [7, FLOOR, -5.3], yawDeg: 180 },
    {
      asset: 'mdl/glass-tray-01',
      position: [6.75, 0.531, -5.3],
      yawDeg: 185,
      collider: 'none',
    },
    { asset: 'mdl/kettle-01', position: [7.3, 0.941, -5.3], yawDeg: 150, collider: 'none' },
    { asset: 'mdl/bench-wood-01', position: [8.85, FLOOR, -8.5], yawDeg: 90 },
    // The booking office: the desk under the ticket window, the phone, a stool, the almirah.
    {
      id: 'booking-desk',
      asset: 'mdl/table-wood-01',
      position: [8.745, FLOOR, -15.55],
      yawDeg: 90,
    },
    {
      id: 'phone',
      asset: 'mdl/phone-rotary-01',
      position: [8.65, 0.77, -15],
      yawDeg: -90,
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: [8.1, FLOOR, -14.55], yawDeg: 15 },
    { id: 'almirah', asset: 'mdl/almirah-steel-01', position: [6, FLOOR, -16.625] },
    // ── The projection room ──
    // The projector at its port, the lens 0.2 m off the wall, 4.85 m up (the port 4.7 … 5.1).
    { id: 'projector', asset: 'mdl/projector-01', position: [4.21, UP, AXIS_Z], yawDeg: -90 },
    { asset: 'mdl/stool-wood-01', position: [4.95, UP, -9.75], yawDeg: -20 },
    // Film cans on a rack on the north wall.
    { asset: 'mdl/shelf-wood-01', position: [5.1, UP, -5.3], yawDeg: 180 },
    { asset: 'mdl/film-cans-01', position: [4.8, UP + 0.101, -5.3], collider: 'none' },
    { asset: 'mdl/film-cans-01', position: [5.3, UP + 0.511, -5.3], yawDeg: 40, collider: 'none' },
    { asset: 'mdl/film-cans-01', position: [4.85, UP + 0.921, -5.3], yawDeg: 75, collider: 'none' },
    // The rewinding bench under the east window, a lantern on it; a steel almirah of spares.
    { id: 'rewind-bench', asset: 'mdl/rewind-bench-01', position: [8.82, UP, -8], yawDeg: -90 },
    {
      id: 'lantern',
      asset: 'mdl/lantern-hurricane-01',
      position: [8.94, UP + 0.85, -7.7],
      collider: 'none',
    },
    { id: 'almirah-projection', asset: 'mdl/almirah-steel-01', position: [8.6, UP, -16.625] },
  ].map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    // Dead since 1986: the lobby's tube, the booking office's bulb, the hall's exit lamp, the
    // projection room's bulb. Only the projectionist's lantern burns.
    { id: 'lobby-tube', kind: 'tube', position: [6.2, 3.45, AXIS_Z], on: false },
    { id: 'booking-bulb', kind: 'bulb', position: [7.2, 3.35, -15.5], on: false },
    { id: 'exit-bulb', kind: 'bulb', position: [-11.1, 2.55, -16.6], on: false },
    { id: 'projection-bulb', kind: 'bulb', position: [6.2, UP + 2.75, AXIS_Z], on: false },
    {
      id: 'projection-lantern',
      kind: 'lantern',
      position: [8.94, UP + 1.05, -7.7],
      flicker: 0.45,
    },
  ],
  markers: {
    // Outside the doors on the forecourt, facing them.
    entrance: { position: [11.5, 0.1, AXIS_Z], yawDeg: 90 },
    lobby: { position: [6, FLOOR, -10], yawDeg: 90 },
    // In the booking office behind the desk, facing the ticket window.
    booking: { position: [7.9, FLOOR, -15.55], yawDeg: -90 },
    // Halfway down the centre aisle, facing the screen.
    auditorium: { position: [-4.45, FLOOR, AXIS_Z], yawDeg: 90 },
    // On the stage before the screen, facing the seats.
    screen: { position: [-13.2, STAGE.top, AXIS_Z], yawDeg: -90 },
    // In the aisle beside the back row's middle seat (the transistor's), facing the screen.
    'back-row': { position: [1.2, BALCONY.top, -10.6], yawDeg: 90 },
    'projection-room': { position: [6.4, UP, -12.5], yawDeg: 90 },
    // At the projector's operating side, facing it.
    projector: { position: [4.2, UP, -10.1], yawDeg: 0 },
    // Resting spots for papers and tapes: the booking desk, the rewinding bench, the counter.
    'collectible-1': { position: [8.75, 0.77, -16], yawDeg: -90 },
    'collectible-2': { position: [8.67, UP + 0.85, -7.8], yawDeg: -90 },
    'collectible-3': { position: [6.6, 0.92, -6.35], yawDeg: 0 },
  },
  // P16.7: the last show's report on the rewinding bench, the film's handbill on the counter.
  items: [
    {
      id: 'show-report',
      document: 'doc:talkies-show-report',
      position: [8.67, UP + 0.85, -7.8],
      yawDeg: -80,
    },
    { id: 'handbill', document: 'doc:musafir-handbill', position: [6.6, 0.92, -6.35], yawDeg: 10 },
  ],
  hideSpots: [
    { id: 'almirah', kind: 'almirah', position: [6, FLOOR, -16.625] },
    { id: 'almirah-projection', kind: 'almirah', position: [8.6, UP, -16.625] },
  ],
  interactables: [
    { id: 'projector', kind: 'projector', position: [4.21, UP + 1.27, AXIS_Z], yawDeg: -90 },
    { id: 'phone', kind: 'phone', position: [8.65, 0.84, -15], yawDeg: -90 },
  ],
  decals: [
    // ── The facade ──
    {
      id: 'marquee',
      kind: 'board',
      position: [LOBBY.x1 + T, PARAPET_TOP + 0.95, AXIS_Z],
      yawDeg: 90,
      sizeM: [4.4, 1.3],
      paint: '#6b1a1f',
      lines: [
        { text: 'राजमहल टॉकीज़', size: 0.56 },
        { text: 'RAJMAHAL TALKIES', size: 0.3 },
      ],
    },
    {
      id: 'show-times',
      kind: 'board',
      position: [LOBBY.x1 + T, 4.7, AXIS_Z],
      yawDeg: 90,
      sizeM: [3, 1],
      paint: '#e6dfc6',
      lines: [
        { text: 'रात का मुसाफ़िर', size: 0.36 },
        { text: 'रोज़ तीन शो', size: 0.26 },
        { text: '3 · 6 · 9', size: 0.3 },
      ],
    },
    {
      id: 'prices',
      kind: 'board',
      position: [LOBBY.x1 + T, 2.2, -15.55],
      yawDeg: 90,
      sizeM: [1.5, 0.5],
      paint: '#24384a',
      lines: [
        { text: 'टिकट घर', size: 0.32 },
        { text: 'बालकनी 5/- · स्टॉल 3/-', size: 0.38 },
        { text: 'BALCONY 5/- · STALL 3/-', size: 0.22 },
      ],
    },
    poster('poster-musafir', [LOBBY.x1 + T, 1.6, -13.2], 90, '#1d2a4a', 'moon', [
      ['रात का मुसाफ़िर', 0.42],
      ['RAAT KA MUSAFIR', 0.16],
      ['आज से · रोज़ 3 शो', 0.16],
    ]),
    poster('poster-phool', [LOBBY.x1 + T, 1.6, -8.8], 90, '#5a1426', 'rose', [
      ['दो फूल', 0.45],
      ['DO PHOOL', 0.2],
      ['शीघ्र आ रही है', 0.14],
    ]),
    // Round the north side, toward the lane: the lobby's wall, torn ones on the hall's.
    poster('poster-toofan', [7.6, 1.6, LOBBY.z1 + T], 0, '#2a3f2a', 'lamp', [
      ['तूफ़ान एक्सप्रेस', 0.4],
      ['TOOFAN EXPRESS', 0.16],
      ['चंद्रकला चित्र प्रस्तुत', 0.14],
    ]),
    poster('poster-rani', [-2.5, 1.7, HALL.z1 + T], 0, '#5c4a1a', 'lotus', [
      ['पहाड़ों की रानी', 0.42],
      ['PAHADON KI RANI', 0.16],
      ['हिमगिरि फ़िल्म्स', 0.14],
    ]),
    poster(
      'poster-sooraj-hall',
      [-7, 1.6, HALL.z1 + T],
      0,
      '#4a2410',
      'sun',
      [
        ['काला सूरज', 0.42],
        ['KAALA SOORAJ', 0.16],
      ],
      false,
      [0.6, 0.85],
    ),
    // ── Inside ──
    poster(
      'poster-sooraj',
      [LOBBY.x0 + T, 1.65, -11.6],
      90,
      '#4a2410',
      'sun',
      [
        ['काला सूरज', 0.42],
        ['KAALA SOORAJ', 0.16],
        ['15 अगस्त से', 0.16],
      ],
      true,
    ),
    poster(
      'poster-rani-lobby',
      [LOBBY.x0 + T, 1.65, -13.2],
      90,
      '#5c4a1a',
      'lotus',
      [
        ['पहाड़ों की रानी', 0.42],
        ['PAHADON KI RANI', 0.16],
        ['शीघ्र आ रही है', 0.16],
      ],
      true,
    ),
    {
      id: 'calendar-1986',
      kind: 'calendar',
      position: [5.23 + 0.0575, 1.6, -15.6],
      yawDeg: 90,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lotus',
      month: '1986-08',
      lines: [{ text: 'पंत किराना भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'no-smoking',
      kind: 'board',
      position: [HALL.x1 - T, 2.6, -13.5],
      yawDeg: -90,
      sizeM: [1.4, 0.42],
      paint: '#e6dfc6',
      lines: [
        { text: 'धूम्रपान निषेध', size: 0.55 },
        { text: 'NO SMOKING', size: 0.3 },
      ],
      interior: true,
    },
    {
      id: 'exit-sign',
      kind: 'board',
      position: [-11.1, 2.45, HALL.z0 + T],
      yawDeg: 0,
      sizeM: [0.6, 0.22],
      paint: '#7a1f1a',
      lines: [{ text: 'बाहर · EXIT', size: 0.7 }],
      interior: true,
    },
    {
      id: 'reel-chart',
      kind: 'board',
      position: [6.6, UP + 1.6, LOBBY.z1 - T],
      yawDeg: 180,
      sizeM: [0.9, 0.55],
      paint: '#26302a',
      lines: [
        { text: 'रात का मुसाफ़िर', size: 0.4 },
        { text: 'रील 7 / 7 · आख़िरी शो', size: 0.3 },
      ],
      interior: true,
    },
  ],
});

/** Whether a POI point is inside the auditorium or the lobby block (interior props). */
function isInside(p: readonly number[]): boolean {
  const x = p[0] ?? 0;
  const z = p[2] ?? 0;
  const within = (b: { x0: number; x1: number; z0: number; z1: number }) =>
    x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
  return within(HALL) || within(LOBBY);
}
