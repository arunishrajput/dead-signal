import { KIT } from '../buildings/kit';
import type { PoiPrefab } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The bus stand (P16.2; GDD §4 Nights 1–2, §6.2, §10, §13): where the highway ends at the edge of
 * town, and where the last bus down never left. The bus (`mdl/bus-01`, Kalaghat Motor Service,
 * `कालाघाट — देहरादून` on its board) stands at the stand with its door open, the passengers'
 * luggage still lashed on the roof. Beside it a concrete platform under a rusted tin lean-to on
 * iron posts, benches against its lime-washed back wall (the stand's board, a timetable, a torn
 * poster from the Rajmahal Talkies); at its east end the booking booth (a ticket window on the
 * bay, a desk with the phone, the timetable, a calendar at August 1986), a woodpile behind it;
 * at its west end a tin chai-and-paan kiosk, shut; by the highway's shoulder a milestone.
 *
 * **Frame:** the POI isn't turned, so local = world − (40, −60): +x east, +z north, y over the
 * −1 m pad. `road:highway` comes in from the south-west and `road:ghat-road` leaves to the
 * south-east, both ending at the centre: everything stands north of them (the bus's south side
 * 2.5 m off the ghat road's end, its nose clear of the highway's), and nothing within 2 m of the
 * line from the centre to the chowk (direction (−0.555, 0.832): the perf route flies it). The bus
 * faces west (yaw −90), its door side (the left, the kerb side) north toward the platform. The
 * booth's room is `booth-0` (`room`). No lamps: nothing here was lit that night. Fares are
 * written `18/-`, as in 1986 (the ₹ sign is from 2010); the operator is fictional.
 */

type V3 = [number, number, number];

/** The bus: its centre and its half-width (the model's sides at ±1.22, its front 4.86 ahead). */
const BUS = { x: 2.3, z: 7, halfW: 1.22, front: 4.86 } as const;
/** The platform under the shelter, and the shelter's back wall (its centreline). */
const PLATFORM = { x0: -1.5, x1: 9.5, z0: 9.6, top: 0.2 } as const;
const WALL_Z = 13;
/** The booth: footprint x 9.8 … 12.8, z 10 … 13, front (−z) to the bay; walls 0.115 thick. */
const BOOTH = { x0: 9.8, x1: 12.8, z0: 10, z1: 13 } as const;
const BT = 0.115 / 2;
const FLOOR = 0.02;
/**
 * The milestone by the highway's shoulder: its centre, its face's normal (toward the road) and
 * the yaw of a decal on that face, (sin, cos) = the normal.
 */
const MILESTONE = { x: -6.8, z: 3.4, nx: 0.8, nz: -0.6, yaw: 126.87 } as const;

/**
 * Every slot or prop material here is a draw call in each pass from the chowk (it casts into the
 * moon's cascades out to 130 m on High), so the stand keeps to five kit slots (paint, concrete,
 * metal, tin; wood only for the booth's door) and four prop materials (paint, metal, glass,
 * wood): no pillar bases (masonry), no wooden frames or shutters, a woodpile not a water tank.
 */

/** An iron post of the shelter (a 0.1 m square kit wall in the metal slot, no base). */
const post = (id: string, x: number) => ({
  id,
  spec: {
    kind: 'wall' as const,
    width: 0.1,
    height: 2.4,
    thickness: 0.1,
    plinth: false,
    outside: 'metal' as const,
    inside: 'metal' as const,
  },
  position: [x - 0.05, PLATFORM.top, 10.05] as V3,
});

export const BUS_STAND_PREFAB: PoiPrefab = PoiPrefabSchema.parse({
  id: 'prefab:bus-stand',
  poi: 'poi:bus-stand',
  buildings: [
    {
      // The booking booth: half-brick, flat-roofed, its ticket window and door on the bay.
      id: 'booth',
      position: [BOOTH.x1, 0, BOOTH.z1],
      yawDeg: 180,
      footprint: [3, 3],
      storeys: [
        {
          height: 2.6,
          thickness: 0.115,
          enterable: true,
          reverb: 'room',
          plinth: false,
          openings: {
            // South, on the bay (x from the west end).
            front: [
              {
                kind: 'window',
                x: 0.25,
                width: 1.3,
                sill: 0.9,
                height: 0.9,
                bars: true,
                glass: false,
                frame: false,
              },
              {
                kind: 'door',
                x: 1.85,
                width: 0.9,
                height: 2,
                frame: false,
                door: { id: 'booth', state: 'closed', hinge: 'right', creak: 1 },
              },
            ],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.25 },
      paint: { color: KIT.palette.ochre, peel: 0.5, inside: '#d4ccb8' },
    },
    {
      // The chai-and-paan kiosk (gumti): a tin box at the platform's west end, its hatch shut.
      id: 'kiosk',
      position: [-2.2, 0, 11.2],
      yawDeg: 180,
      footprint: [2, 1],
      storeys: [
        {
          height: 2.1,
          thickness: 0.05,
          plinth: false,
          outside: 'tin',
          inside: 'tin',
          openings: {
            // Its hatch: a small rolling shutter, pulled down.
            front: [
              { kind: 'shopfront', x: 0.25, width: 1.5, sill: 0.55, height: 0.85, rolling: 0 },
            ],
          },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', eaves: 'front', overhangM: 0.3, infill: 'tin' },
      paint: { color: '#5f6f78', peel: 0 },
    },
  ],
  pieces: [
    // The platform, the shelter's tin lean-to (its low edge to the bay) on iron posts and its
    // back wall.
    {
      id: 'platform',
      spec: {
        kind: 'slab',
        width: PLATFORM.x1 - PLATFORM.x0,
        // To the wall's back face.
        depth: 3.6,
        thickness: 0.4,
        outdoor: true,
      },
      position: [PLATFORM.x0, PLATFORM.top, PLATFORM.z0],
    },
    {
      id: 'shelter-roof',
      spec: {
        kind: 'roof',
        style: 'tin',
        shape: 'lean-to',
        width: 11,
        depth: 3,
        pitchDeg: 10,
        overhang: 0.15,
        infill: 'none',
      },
      position: [PLATFORM.x0, 2.6, 10],
    },
    post('post-west', -1.2),
    post('post-mid-west', 2.5),
    post('post-mid-east', 6.2),
    post('post-east', 9.2),
    {
      id: 'shelter-wall',
      spec: { kind: 'wall', width: 11, height: 2.93, plinth: false },
      position: [PLATFORM.x0, PLATFORM.top, WALL_Z],
      paint: { color: KIT.palette.fadedGreen, peel: 0.5 },
    },
    // The milestone: a squat concrete block by the highway's shoulder, its face to the road (a
    // kit wall turned so its outside face looks along the normal, centred on the milestone).
    {
      id: 'milestone',
      spec: {
        kind: 'wall',
        width: 0.4,
        height: 0.75,
        thickness: 0.25,
        plinth: false,
        outside: 'concrete',
        inside: 'concrete',
      },
      position: [MILESTONE.x + 0.2 * MILESTONE.nz, 0, MILESTONE.z - 0.2 * MILESTONE.nx],
      yawDeg: -53.13,
    },
  ],
  props: [
    // The last bus down, its door open (the model's own box: the bus isn't enterable).
    {
      id: 'bus',
      asset: 'mdl/bus-01',
      position: [BUS.x, 0, BUS.z],
      yawDeg: -90,
      box: { center: [0, 1.45, 0], half: [1.25, 1.45, 4.88] },
    },
    // The shelter: benches against the wall, two trunks left on the platform.
    { asset: 'mdl/bench-wood-01', position: [1, PLATFORM.top, 12.67] },
    { asset: 'mdl/bench-wood-01', position: [4.3, PLATFORM.top, 12.67] },
    { asset: 'mdl/bench-wood-01', position: [7.4, PLATFORM.top, 12.67] },
    { asset: 'mdl/tin-trunk-01', position: [5.6, PLATFORM.top, 10.9], yawDeg: 12 },
    { asset: 'mdl/tin-trunk-01', position: [2.1, PLATFORM.top, 11.2], yawDeg: -80 },
    // Behind the booth, the kiosk's firewood stacked against its back wall (a hide spot).
    {
      id: 'woodpile',
      asset: 'mdl/woodpile-01',
      position: [11.3, 0, 13.8],
      yawDeg: 90,
      box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
    },
    // The booth: the desk under the ticket window, the phone, a stool.
    {
      id: 'booth-desk',
      asset: 'mdl/table-wood-01',
      position: [10.75, FLOOR, BOOTH.z0 + BT + 0.37],
      yawDeg: 180,
    },
    {
      id: 'phone',
      asset: 'mdl/phone-rotary-01',
      position: [10.35, 0.77, 10.45],
      yawDeg: 10,
      collider: 'none',
    },
    { asset: 'mdl/stool-wood-01', position: [10.2, FLOOR, 11.5], yawDeg: 20 },
  ].map((p) => ({ ...p, interior: isInside(p.position) })),
  markers: {
    // On the platform under the shelter, facing the bus.
    shelter: { position: [4, PLATFORM.top, 11.6], yawDeg: 0 },
    // In the booth behind the desk, facing the ticket window.
    booth: { position: [11.3, FLOOR, 11.55], yawDeg: 0 },
    // Outside the bus's open door, facing it.
    'bus-door': { position: [0.3, 0, 9.1], yawDeg: 0 },
    // Beside the door where the conductor called the stops, facing out to the highway.
    conductor: { position: [-0.55, 0, 8.85], yawDeg: 38 },
    // Resting spots for papers and tapes: the booth's desk, a shelter bench.
    'collectible-1': { position: [11.05, 0.77, 10.45], yawDeg: 0 },
    'collectible-2': { position: [4.6, PLATFORM.top + 0.45, 12.67], yawDeg: 0 },
  },
  // P16.7: the conductor's waybill on the booth's desk.
  items: [
    { id: 'waybill', document: 'doc:bus-waybill', position: [11.05, 0.77, 10.45], yawDeg: 8 },
  ],
  hideSpots: [
    // Crouched behind it, away from the bay: its front faces north.
    { id: 'woodpile', kind: 'woodpile', position: [11.3, 0, 13.8] },
  ],
  interactables: [{ id: 'phone', kind: 'phone', position: [10.35, 0.84, 10.45] }],
  decals: [
    // ── The bus: its destination board, the operator's name on both sides ──
    {
      id: 'bus-destination',
      kind: 'board',
      position: [BUS.x - BUS.front, 2.31, BUS.z],
      yawDeg: -90,
      sizeM: [1.6, 0.26],
      paint: '#141414',
      lines: [{ text: 'कालाघाट — देहरादून', size: 0.88 }],
    },
    {
      id: 'bus-operator-left',
      kind: 'board',
      position: [BUS.x + 0.6, 2.33, BUS.z + BUS.halfW],
      yawDeg: 0,
      sizeM: [5.6, 0.3],
      paint: '#3a0b09',
      lines: [{ text: 'कालाघाट मोटर सर्विस · KALAGHAT MOTOR SERVICE', size: 0.8 }],
    },
    {
      id: 'bus-operator-right',
      kind: 'board',
      position: [BUS.x - 0.6, 2.33, BUS.z - BUS.halfW],
      yawDeg: 180,
      sizeM: [5.6, 0.3],
      paint: '#3a0b09',
      lines: [{ text: 'कालाघाट मोटर सर्विस · KALAGHAT MOTOR SERVICE', size: 0.8 }],
    },
    // ── The shelter's back wall ──
    {
      id: 'board-stand',
      kind: 'board',
      position: [3.2, 2.35, WALL_Z - KIT.dims.wallM / 2],
      yawDeg: 180,
      sizeM: [3, 0.7],
      paint: '#1f4a6b',
      lines: [
        { text: 'बस अड्डा कालाघाट', size: 0.5 },
        { text: 'BUS STAND · KALAGHAT', size: 0.28 },
      ],
    },
    {
      id: 'board-routes',
      kind: 'board',
      position: [7.1, 1.75, WALL_Z - KIT.dims.wallM / 2],
      yawDeg: 180,
      sizeM: [1.6, 1.1],
      paint: '#e6dfc6',
      lines: [
        { text: 'देहरादून · हल्द्वानी', size: 0.22 },
        { text: 'अल्मोड़ा · नैनीताल', size: 0.22 },
        { text: 'पहली बस सुबह 6:00', size: 0.18 },
        { text: 'आख़िरी बस रात 8:30', size: 0.18 },
      ],
    },
    {
      id: 'poster-musafir',
      kind: 'poster',
      position: [-0.4, 1.55, WALL_Z - KIT.dims.wallM / 2],
      yawDeg: 180,
      sizeM: [0.6, 0.85],
      paint: '#1d2a4a',
      art: 'moon',
      lines: [
        { text: 'रात का मुसाफ़िर', size: 0.42 },
        { text: 'RAAT KA MUSAFIR', size: 0.16 },
        { text: 'राजमहल टॉकीज़ · रोज़ 3 शो', size: 0.16 },
      ],
    },
    // ── The booth and the kiosk ──
    {
      id: 'board-booth',
      kind: 'board',
      position: [11.3, 2.3, BOOTH.z0 - BT],
      yawDeg: 180,
      sizeM: [2.6, 0.38],
      paint: '#7a1f1a',
      lines: [
        { text: 'टिकट · पूछताछ', size: 0.55 },
        { text: 'BOOKING · ENQUIRY', size: 0.3 },
      ],
    },
    {
      id: 'board-kiosk',
      kind: 'board',
      position: [-3.2, 1.92, 11.2 - 1 - 0.025],
      yawDeg: 180,
      sizeM: [1.6, 0.32],
      paint: '#9e1c22',
      lines: [
        { text: 'चाय · पान', size: 0.62 },
        { text: 'बीड़ी · माचिस · बिस्कुट', size: 0.38 },
      ],
    },
    {
      id: 'milestone-face',
      kind: 'board',
      position: [MILESTONE.x + 0.125 * MILESTONE.nx, 0.5, MILESTONE.z + 0.125 * MILESTONE.nz],
      yawDeg: MILESTONE.yaw,
      sizeM: [0.36, 0.34],
      paint: '#e8e4d8',
      lines: [
        { text: 'देहरादून', size: 0.4 },
        { text: '112', size: 0.45 },
      ],
    },
    // Inside the booth: the timetable on the back wall, the calendar on the west wall.
    {
      id: 'timetable',
      kind: 'board',
      position: [11.3, 1.6, BOOTH.z1 - BT],
      yawDeg: 180,
      sizeM: [1.5, 1],
      paint: '#26302a',
      lines: [
        { text: 'समय सारणी', size: 0.2 },
        { text: 'देहरादून  6:00 · 10:00 · 14:00 · 22:30', size: 0.15 },
        { text: 'हल्द्वानी  7:00 · 13:00', size: 0.15 },
        { text: 'अल्मोड़ा  8:30 · 15:30', size: 0.15 },
        { text: 'किराया: देहरादून 18/-', size: 0.14 },
      ],
      interior: true,
    },
    {
      id: 'calendar-1986',
      kind: 'calendar',
      position: [BOOTH.x0 + BT, 1.6, 12],
      yawDeg: 90,
      sizeM: [0.4, 0.6],
      paint: '#6b2a5c',
      art: 'sun',
      month: '1986-08',
      lines: [{ text: 'तिवारी मिष्ठान्न भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
  ],
});

/** Whether a POI point is inside the booth (interior props). */
function isInside(p: readonly number[]): boolean {
  const x = p[0] ?? 0;
  const z = p[2] ?? 0;
  return x > BOOTH.x0 && x < BOOTH.x1 && z > BOOTH.z0 && z < BOOTH.z1;
}
