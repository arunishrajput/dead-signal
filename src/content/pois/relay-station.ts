import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Jan Vani Kalaghat relay station (P16.3 the gate, P17.4 the rest; GDD §2.3, §4 Night 1 and
 * Night 5 "Aadhi Raat", §5, §6.2, §13): a 1950s government broadcast station on the north ridge,
 * dead since Shravan Amavasya 1986. Its gate, chained, where the service road reaches the pad from
 * the west-south-west, between two wings of the compound wall, with the station's board; the wall
 * carried round the pad; beside the gate the watchman's hut and its **wicket** (locked: Night 5's
 * way in with the Negis' key). Inside, the yard round the 120 m mast's foot (its railing open to
 * the south for the ladder; the feeder's trench from the transmitter hall; a water tank, a
 * floodlight), and east of it the station: cream lime-wash with a faded green band under flat RCC
 * roofs, its front west to the gate. The **transmitter hall** (5 m high: a row of grey transmitter
 * cabinets, the HT switch on its panel, the night engineer's desk with his logbook and cassette
 * recorder, a clock stopped at twelve), behind it the **generator room** (the diesel on its plinth,
 * its day-tank, drums, a workbench with the starting handle) with a door to the yard; the
 * **corridor** from the main door (a notice board, a bench, the ON AIR lamp over the studio's
 * door), off it the **studio** (panelled, the table, the microphone, a chair facing the glass), the
 * **control room** (the mixing desk, two tape machines, the tape rack) with the **glass** between
 * them, the **manager's office** (Dinesh's desk, a steel almirah, the coverage map, a calendar at
 * August 1986) and the **record library**. No power: every lamp is registered off (the
 * orchestrator lights them when the generator runs).
 *
 * **Frame:** the POI's (unturned: local = world − (100, 760)), the pad's centre at +120 m (flat over
 * x −36…36, z −36…32). The gate's line runs across the road at (−38, −13) along `a` =
 * (−0.327, 0.945), its face out down the road; the drive runs from it to the centre, a power pole
 * stands at (−17.15, −0.29) north of it (the ridge line's last; wires west at ~8 m). The mast's
 * foot is at (0, 14) (`content/tuning/mast.ts`): nothing stands in x −7…7, z 7…21 but its railing.
 * The station's buildings stand at yaw 0, one per room (a room is one storey's box), neighbours'
 * walls back to back (outside faces touching), each doorway between them a framed opening in one
 * wall (a leaf or none), a frameless one 0.2 m wider in the other and a stone sill across (the
 * post office's way). Rooms: `transmitter-hall-0` (`hall` reverb), `generator-room-0`,
 * `corridor-0`, `studio-0`, `control-room-0`, `office-0`, `library-0`. The hut beside the gate
 * stands at the wing's 71° (not a room: a passage). Props are filed under one material, `wood`
 * (`scripts/blender/props-relay.py`), bar the studio window's panes (`glass`).
 */

type V3 = [number, number, number];
type Props = NonNullable<PoiPrefabInput['props']>;
type Pieces = NonNullable<PoiPrefabInput['pieces']>;
type Decals = NonNullable<PoiPrefabInput['decals']>;

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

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

// ── The wicket and the watchman's hut ───────────────────────────────────────────────────────
/** `wall-south` starts here and runs along U (yaw 71); the compound's inside is along IN. */
const WING = [-37.05, -15.74] as const;
const U = [0.3256, -0.9455] as const;
const IN = [0.9455, 0.3256] as const;
/** The hut spans 1.3…3.3 m along the wing; its outer wall's centreline 0.23 m inside the wing's. */
const HUT_A = 1.3;
const HUT: V3 = [
  r4(WING[0] + HUT_A * U[0] + 0.23 * IN[0]),
  0,
  r4(WING[1] + HUT_A * U[1] + 0.23 * IN[1]),
];
/** A point in the hut's frame (x along the wing, z into the compound) in the POI's. */
const atHut = (x: number, z: number, y = 0): V3 => [
  r4(HUT[0] + x * U[0] + z * IN[0]),
  y,
  r4(HUT[2] + x * U[1] + z * IN[1]),
];

// ── The station (footprints on wall centrelines) ────────────────────────────────────────────
const CREAM = { color: '#d9cdaa', peel: 0.28, inside: '#d6d1bd' } as const;
const GREEN = '#506b4c';
const HALL_H = 5;
const LOW_H = 3.4;
const GEN_H = 3.6;
/** Floors: a ground storey's slab top (`PREFAB_DEFAULTS.groundFloorM`). */
const F = 0.02;

/** A glazed window (steel-framed in the kit's wood): dirty panes, no shutters, no bars. */
const glazed = (x: number, width = 1.2, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width,
  glass: true,
  shutters: 'none' as const,
  bars: false,
  ...extra,
});
/** A high window in the transmitter hall. */
const high = (x: number) => glazed(x, 1, { sill: 3.2, height: 1.2 });
/** A framed doorway with no leaf. */
const doorway = (x: number, width = 0.9) => ({
  kind: 'door' as const,
  x,
  width,
  door: { state: 'none' as const },
});
/** The other wall's side of a doorway between two buildings: frameless, 0.2 m wider. */
const through = (x: number, width = 1.1) => ({
  kind: 'door' as const,
  x,
  width,
  frame: false,
  door: { state: 'none' as const },
});
/** A door with a leaf: closed, creaky. */
const leaf = (x: number, id: string, width = 0.9, hinge: 'left' | 'right' = 'left') => ({
  kind: 'door' as const,
  x,
  width,
  door: { id, state: 'closed' as const, hinge, creak: 0.9 },
});
/** The opening for the studio's glass in either wall (the glass is a prop between them). */
const glassOpening = (x: number) => ({
  kind: 'window' as const,
  x,
  width: 2,
  sill: 0.95,
  height: 1.1,
  frame: false,
  glass: false,
  shutters: 'none' as const,
  bars: false,
});

/** A storey of one of the station's rooms. */
const room = (
  height: number,
  openings: Record<string, unknown[]>,
  extra: Record<string, unknown> = {},
) => ({ height, enterable: true, reverb: 'room' as const, openings, ...extra });

const rcc = (parapet = 0.6) => ({ style: 'rcc' as const, parapet });

/**
 * A faded green band 0.25 m tall standing 4 cm proud of a wall's outside face, from `a` to `b`
 * along it (the face's other coordinate is `at`), its foot at `y` (the post office's band).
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
  const paint = { color: GREEN, peel: 0.5 };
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

/** A stone sill across two walls' depth in a doorway between buildings. */
const sill = (id: string, x: number, z: number, width: number, alongZ = false) => ({
  id,
  spec: {
    kind: 'slab' as const,
    width: alongZ ? 0.46 : width,
    depth: alongZ ? width : 0.46,
    thickness: 0.1,
  },
  position: [x, 0.05, z] as V3,
});

/** The compound wall: a free masonry wall from (x, z) at a yaw, the wings' spec. */
const compound = (id: string, x: number, z: number, yawDeg: number, width: number, y = 0) => ({
  id,
  spec: { ...wall, width, height: r4(wall.height - y) },
  position: [x, y, z] as V3,
  yawDeg,
});

// ── The generator (its prop at yaw 180: Blender (bx, by, bz) lands at (GEN.x − bx, F + bz,
// GEN.z + by), `scripts/blender/props-relay.py` generator-diesel) ────────────────────────────
const GEN = { x: 15.5, z: 20.285 } as const;
const atGen = (bx: number, by: number, bz: number): V3 => [
  r4(GEN.x - bx),
  r4(F + bz),
  r4(GEN.z + by),
];
/** The HT switch's cubicle on the hall's east wall, facing west (yaw −90). */
const HT = { x: 21.725, z: 12 } as const;

const PIECES: Pieces = [
  // The gate's wings and posts (P16.3): the wings run along −a (yaw 71), their outside faces out
  // down the road. `wall-south` now has the wicket's frameless cut 1.65…2.95 m from its post end.
  { id: 'wall-north', spec: wall, position: [-43.53, 0, 2.97], yawDeg: 71 },
  {
    id: 'wall-south',
    spec: { ...wall, openings: [{ kind: 'door', x: 1.65, width: 1.3, frame: false }] },
    position: [WING[0], 0, WING[1]],
    yawDeg: 71,
  },
  { id: 'post-north', spec: post, position: [-38.9, 0, -10.4], yawDeg: 71 },
  { id: 'post-south', spec: post, position: [-37.1, 0, -15.6], yawDeg: 71 },
  // The compound wall carried round the pad: south (its west stretch sunk 0.7 m where the ground
  // falls away past the pad), east, north and back to the north wing's end.
  compound('wall-s1', -32.6, -29, 0, 12.6, -0.7),
  compound('wall-s2', -20, -29, 0, 50.115),
  compound('wall-e', 30, -28.885, -90, 57),
  compound('wall-n', 29.885, 28, 180, 60.885),
  compound('wall-nw', -31, 28, 116.6, 27.99),
  // The feeder's trench from the transmitter hall's west wall to the mast's foot: covered in
  // concrete slabs, under the railing.
  {
    id: 'trench',
    spec: { kind: 'slab', width: 8.685, depth: 0.7, thickness: 0.12, outdoor: true },
    position: [1.2, 0.06, 11.65],
  },
  // Stone sills in the doorways between the station's buildings.
  sill('sill-hall', 14.9, 7.655, 1.4),
  sill('sill-generator', 17.5, 15.885, 1.3),
  sill('sill-studio', 11.4, 5.425, 1.1),
  sill('sill-control', 15.5, 5.425, 1.1),
  sill('sill-office', 18.9, 5.425, 1.1),
  sill('sill-library', 22.5, 5.425, 1.1),
  // The faded green band: round the low block and the corridor under their parapets, round the
  // hall's top and the generator room's.
  band('band-west-low', 'west', 9.885, 1.425, 7.885, 3.0),
  band('band-south-low', 'south', 1.425, 9.885, 24.805, 3.0),
  band('band-east-library', 'east', 24.805, 1.425, 5.655, 3.0),
  band('band-east-corridor', 'east', 25.115, 5.655, 7.885, 3.0),
  band('band-north-corridor', 'north', 7.885, 22.115, 25.115, 3.0),
  band('band-hall-west', 'west', 9.885, 7.885, 16.115, 4.6),
  band('band-hall-east', 'east', 22.115, 7.885, 16.115, 4.6),
  band('band-hall-north', 'north', 16.115, 9.885, 22.115, 4.6),
  band('band-gen-west', 'west', 11.885, 16.115, 21.345, 3.2),
  band('band-gen-north', 'north', 21.345, 11.885, 19.115, 3.2),
  band('band-gen-east', 'east', 19.115, 16.115, 21.345, 3.2),
];

const PROPS: Props = [
  // ── The gate (P16.3) and the yard ──
  {
    id: 'gate',
    asset: 'mdl/gate-iron-01',
    position: [GATE[0], 0, GATE[1]],
    yawDeg: -109,
    box: { center: [0, 1.1, 0], half: [2.6, 1.1, 0.15] },
  },
  // The watchman's stool by the hut, inside the wall.
  { id: 'watchman-stool', asset: 'mdl/stool-wood-01', position: atHut(2.3, 0.8), yawDeg: -60 },
  // The railing round the mast's foot (its sides collide as boxes: `colliders`).
  { id: 'mast-fence', asset: 'mdl/mast-fence-01', position: [0, 0, 14], collider: 'none' },
  {
    id: 'water-tank',
    asset: 'mdl/water-tank-relay-01',
    position: [-11, 0, 15],
    box: { center: [0, 0.65, 0], half: [0.6, 0.65, 0.6] },
  },
  { id: 'floodlight', asset: 'mdl/floodlight-pole-01', position: [-6.5, 0, 4.5], yawDeg: 60 },
  // Drums by the generator room's yard door.
  { asset: 'mdl/diesel-drum-01', position: [10.9, 0, 20.45], yawDeg: 20 },
  { asset: 'mdl/diesel-drum-01', position: [11.05, 0, 21.15], yawDeg: -35 },
  { asset: 'mdl/diesel-drum-01', position: [10.35, 0, 20.85], yawDeg: 70 },
  // The generator's stack above its room's roof.
  {
    id: 'exhaust',
    asset: 'mdl/exhaust-pipe-01',
    position: [atGen(-0.3, 0.4, 0)[0], r4(GEN_H + 0.15), atGen(-0.3, 0.4, 0)[2]],
    collider: 'none',
  },
  // ── The transmitter hall ──
  ...[11.5, 12.5, 13.5, 14.5, 15.5].map((x, i) => ({
    id: `transmitter-${i + 1}`,
    asset: 'mdl/transmitter-01',
    position: [x, F, 15.445] as V3,
    yawDeg: 180,
  })),
  { id: 'ht-switch', asset: 'mdl/ht-switch-01', position: [HT.x, F, HT.z], yawDeg: -90 },
  // The night engineer's desk by the corridor's door: his logbook, his cassette recorder.
  { id: 'engineer-desk', asset: 'mdl/table-wood-01', position: [12.2, F, 8.6] },
  { asset: 'mdl/chair-office-01', position: [12.25, F, 9.35], yawDeg: 172 },
  {
    id: 'logbook',
    asset: 'mdl/ledger-open-01',
    position: [11.95, 0.77, 8.62],
    collider: 'none',
  },
  {
    id: 'engineer-tape',
    asset: 'mdl/cassette-recorder-01',
    position: [12.62, 0.77, 8.5],
    yawDeg: 10,
    collider: 'none',
  },
  { asset: 'mdl/wall-clock-01', position: [12.2, 2.4, 8.115], collider: 'none' },
  // The feeder's trench across the floor from the cabinets to the west wall.
  ...[10.6, 11.6, 12.6, 13.6].map((x) => ({
    asset: 'mdl/trench-cover-01',
    position: [x, F, 12] as V3,
    collider: 'none' as const,
  })),
  ...[12.9, 13.9].map((z) => ({
    asset: 'mdl/trench-cover-01',
    position: [14.4, F, z] as V3,
    yawDeg: 90,
    collider: 'none' as const,
  })),
  // ── The generator room ──
  {
    id: 'generator',
    asset: 'mdl/generator-diesel-01',
    position: [GEN.x, F, GEN.z],
    yawDeg: 180,
    box: { center: [0, 0.6, 0], half: [1.05, 0.6, 0.45] },
  },
  { id: 'workbench', asset: 'mdl/workbench-01', position: [13.8, F, 16.715] },
  { asset: 'mdl/diesel-drum-01', position: [12.55, F, 20.65], yawDeg: 15 },
  { asset: 'mdl/diesel-drum-01', position: [13.2, F, 20.75], yawDeg: -50 },
  // ── The corridor ──
  { asset: 'mdl/bench-wood-01', position: [20.5, F, 7.47] },
  {
    id: 'on-air-lamp',
    asset: 'mdl/on-air-lamp-01',
    position: [11.95, 2.35, 5.885],
    collider: 'none',
  },
  // ── The studio: the table, the microphone, the register, her chair facing the glass ──
  { id: 'studio-table', asset: 'mdl/table-wood-01', position: [12.1, F, 3.34], yawDeg: 90 },
  {
    id: 'microphone',
    asset: 'mdl/microphone-01',
    position: [12.05, 0.77, 3.22],
    yawDeg: -90,
    collider: 'none',
  },
  {
    id: 'register',
    asset: 'mdl/ledger-open-01',
    position: [12.0, 0.77, 3.5],
    yawDeg: -90,
    collider: 'none',
  },
  { id: 'studio-chair', asset: 'mdl/chair-office-01', position: [11.3, F, 3.34], yawDeg: 90 },
  { asset: 'mdl/wall-clock-01', position: [10.115, 2.3, 3.34], yawDeg: 90, collider: 'none' },
  // ── The control room ──
  { id: 'mixing-desk', asset: 'mdl/mixing-desk-01', position: [13.715, F, 2.75], yawDeg: 90 },
  { asset: 'mdl/chair-office-01', position: [14.55, F, 2.8], yawDeg: -95 },
  { asset: 'mdl/tape-machine-01', position: [16.815, F, 2.3], yawDeg: -90 },
  { asset: 'mdl/tape-machine-01', position: [16.815, F, 3.0], yawDeg: -90 },
  { asset: 'mdl/tape-rack-01', position: [16.92, F, 4.45], yawDeg: -90 },
  { asset: 'mdl/wall-clock-01', position: [17.115, 2.45, 2.65], yawDeg: -90, collider: 'none' },
  // ── The manager's office ──
  { id: 'manager-desk', asset: 'mdl/table-wood-01', position: [19.5, F, 2.75] },
  { asset: 'mdl/chair-office-01', position: [19.5, F, 2.1] },
  {
    id: 'manager-phone',
    asset: 'mdl/phone-desk-01',
    position: [19.95, 0.77, 2.85],
    collider: 'none',
  },
  {
    asset: 'mdl/ledger-open-01',
    position: [19.2, 0.77, 2.72],
    yawDeg: 180,
    collider: 'none',
  },
  { id: 'almirah', asset: 'mdl/almirah-post-01', position: [21.075, F, 4.3], yawDeg: -90 },
  {
    id: 'map',
    asset: 'mdl/wall-map-01',
    position: [17.575, 1.6, 4.4],
    yawDeg: 90,
    collider: 'none',
  },
  // ── The record library ──
  { asset: 'mdl/tape-rack-01', position: [22.35, F, 1.85] },
  { asset: 'mdl/tape-rack-01', position: [23.9, F, 1.85] },
  { asset: 'mdl/tape-rack-01', position: [21.98, F, 3.85], yawDeg: 90 },
  { asset: 'mdl/wall-shelf-01', position: [24.0, 1.2, 5.425], yawDeg: 180, collider: 'none' },
];

/** The rooms' boxes (x0, z0, x1, z1, top): props inside draw with the interior. */
const ROOMS: readonly (readonly [number, number, number, number, number])[] = [
  [10, 8, 22, 16, HALL_H],
  [12, 16.23, 19, 21.23, GEN_H],
  [10, 5.77, 25, 7.77, LOW_H],
  [10, 1.54, 13, 5.54, LOW_H],
  [13.23, 1.54, 17.23, 5.54, LOW_H],
  [17.46, 1.54, 21.46, 5.54, LOW_H],
  [21.69, 1.54, 24.69, 5.54, LOW_H],
];

function isInside(p: readonly number[]): boolean {
  const [x = 0, y = 0, z = 0] = p;
  return ROOMS.some(([x0, z0, x1, z1, top]) => x > x0 && x < x1 && z > z0 && z < z1 && y < top);
}

/** A painted plate over a door on the corridor's side. */
const plate = (id: string, x: number, hi: string, en: string, width = 1.0): Decals[number] => ({
  id,
  kind: 'board',
  position: [x, 2.35, 5.885],
  sizeM: [width, 0.2],
  paint: '#e4dcc2',
  lines: [
    { text: hi, size: 0.5 },
    { text: en, size: 0.28 },
  ],
  interior: true,
});

const DECALS: Decals = [
  // ── Outside ──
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
  {
    id: 'station-board',
    kind: 'board',
    position: [9.885, 3.6, 12],
    yawDeg: -90,
    sizeM: [4.2, 0.85],
    paint: '#e7e1cc',
    lines: [
      { text: 'जन वाणी केंद्र · कालाघाट', size: 0.36 },
      { text: 'JAN VANI · KALAGHAT RELAY STATION', size: 0.22 },
      { text: 'स्थापित 1952 · 1008 kHz', size: 0.2 },
    ],
  },
  // ── The transmitter hall ──
  {
    id: 'frequency-board',
    kind: 'board',
    position: [13.5, 3.3, 15.885],
    yawDeg: 180,
    sizeM: [2.4, 0.5],
    paint: '#1f2a24',
    lines: [
      { text: '1008 kHz · मध्यम तरंग', size: 0.46 },
      { text: 'जन वाणी · कालाघाट · 10 kW', size: 0.3 },
    ],
    interior: true,
  },
  {
    id: 'danger-plate',
    kind: 'board',
    position: [21.565, 1.17, 11.95],
    yawDeg: -90,
    sizeM: [0.3, 0.18],
    paint: '#e8dfc8',
    lines: [
      { text: 'खतरा · DANGER', size: 0.4 },
      { text: '11 kV', size: 0.36 },
    ],
    interior: true,
  },
  // ── The generator room ──
  {
    id: 'no-smoking',
    kind: 'board',
    position: [12.115, 1.8, 20.4],
    yawDeg: 90,
    sizeM: [0.6, 0.25],
    paint: '#8e1b17',
    lines: [
      { text: 'धूम्रपान निषेध', size: 0.48 },
      { text: 'NO SMOKING', size: 0.3 },
    ],
    interior: true,
  },
  // ── The corridor: plates over the doors, the ON AIR board, the notice board ──
  {
    id: 'on-air-board',
    kind: 'board',
    position: [11.95, 2.64, 5.885],
    sizeM: [0.62, 0.2],
    paint: '#e4dcc2',
    lines: [{ text: 'प्रसारण · ON AIR', size: 0.62 }],
    interior: true,
  },
  {
    id: 'hall-plate',
    kind: 'board',
    position: [15.6, 2.45, 7.655],
    yawDeg: 180,
    sizeM: [1.4, 0.24],
    paint: '#e4dcc2',
    lines: [
      { text: 'ट्रांसमीटर कक्ष', size: 0.5 },
      { text: 'TRANSMITTER HALL', size: 0.28 },
    ],
    interior: true,
  },
  plate('control-plate', 16.05, 'नियंत्रण कक्ष', 'CONTROL ROOM', 0.9),
  plate('office-plate', 19.45, 'केंद्र प्रबंधक', 'STATION MANAGER'),
  plate('library-plate', 23.05, 'अभिलेखागार', 'RECORD LIBRARY', 0.95),
  {
    id: 'notice-board',
    kind: 'board',
    position: [20.5, 1.6, 7.655],
    yawDeg: 180,
    sizeM: [1.0, 0.75],
    paint: '#2b3a2f',
    lines: [
      { text: 'सूचना · NOTICE', size: 0.2 },
      { text: 'रात्रि पाली — हरिप्रसाद', size: 0.15 },
      { text: 'आधी रात की चिट्ठियाँ · रात 11 बजे', size: 0.13 },
      { text: 'अगस्त 1986', size: 0.13 },
    ],
    interior: true,
  },
  // ── The studio: behind her, the show's card and the clock ──
  {
    id: 'show-card',
    kind: 'board',
    position: [10.115, 1.55, 4.45],
    yawDeg: 90,
    sizeM: [0.55, 0.32],
    paint: '#e4dcc2',
    lines: [
      { text: 'आधी रात की चिट्ठियाँ', size: 0.4 },
      { text: 'रात 11 बजे · शारदा नेगी', size: 0.3 },
    ],
    interior: true,
  },
  {
    id: 'silence',
    kind: 'board',
    position: [10.6, 2.0, 5.425],
    yawDeg: 180,
    sizeM: [0.5, 0.2],
    paint: '#e4dcc2',
    lines: [
      { text: 'कृपया शांत रहें', size: 0.48 },
      { text: 'SILENCE', size: 0.3 },
    ],
    interior: true,
  },
  // ── The control room ──
  {
    id: 'schedule',
    kind: 'board',
    position: [14.3, 1.7, 5.425],
    yawDeg: 180,
    sizeM: [0.7, 0.55],
    paint: '#2b3a2f',
    lines: [
      { text: 'कार्यक्रम सूची · अगस्त 1986', size: 0.2 },
      { text: '21:00 समाचार', size: 0.16 },
      { text: '22:00 फ़िल्मी गीत', size: 0.16 },
      { text: '23:00 आधी रात की चिट्ठियाँ', size: 0.16 },
    ],
    interior: true,
  },
  {
    id: 'calendar-control',
    kind: 'calendar',
    position: [14.2, 1.7, 1.655],
    sizeM: [0.4, 0.6],
    paint: '#2d5f7a',
    art: 'sun',
    month: '1986-08',
    lines: [{ text: 'जन वाणी · 1986', size: 0.9 }],
    interior: true,
  },
  // ── The manager's office ──
  {
    id: 'calendar-office',
    kind: 'calendar',
    position: [17.575, 1.75, 3.0],
    yawDeg: 90,
    sizeM: [0.4, 0.6],
    paint: '#7a2d2d',
    art: 'lotus',
    month: '1986-08',
    lines: [{ text: 'पंत किराना भंडार · कालाघाट', size: 0.9 }],
    interior: true,
  },
  {
    id: 'map-title',
    kind: 'board',
    position: [17.575, 2.22, 4.4],
    yawDeg: 90,
    sizeM: [0.95, 0.16],
    paint: '#e4dcc2',
    lines: [{ text: 'जन वाणी · प्रसारण क्षेत्र · 1008 kHz', size: 0.7 }],
    interior: true,
  },
];

const input: PoiPrefabInput = {
  id: 'prefab:relay-station',
  poi: 'poi:relay-station',
  buildings: [
    {
      // The watchman's hut beside the gate, set into the wall: the wicket in its outer wall, an
      // open doorway into the yard, a window to the gate. Not a room (it stands at 71°).
      id: 'wicket-hut',
      position: HUT,
      yawDeg: 71,
      footprint: [2, 2],
      storeys: [
        {
          height: 2.6,
          openings: {
            back: [
              {
                kind: 'door',
                x: 0.45,
                width: 1.1,
                door: { id: 'wicket', state: 'locked', hinge: 'left', creak: 1 },
              },
            ],
            front: [doorway(0.45, 1.1)],
            left: [
              {
                kind: 'window',
                x: 0.6,
                width: 0.8,
                sill: 1.0,
                height: 0.8,
                glass: false,
                shutters: 'open',
                bars: false,
              },
            ],
          },
        },
      ],
      roof: rcc(0.3),
      paint: CREAM,
    },
    {
      // The transmitter hall: 12 × 8 m, 5 m high; high windows east and west.
      id: 'transmitter-hall',
      position: [10, 0, 8],
      footprint: [12, 8],
      storeys: [
        room(
          HALL_H,
          {
            // South (x from the west end): the doorway from the corridor.
            back: [doorway(5, 1.2)],
            // North (x from the east end): the way into the generator room.
            front: [doorway(3.3, 1.1)],
            // West (x from the north end): two high windows either side of the station's board.
            left: [high(0.5), high(6.5)],
            // East (x from the south end): two high windows over the HT switch's panel.
            right: [high(1.5), high(5.3)],
          },
          { reverb: 'hall' },
        ),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
    {
      // The generator room behind the hall: 7 × 5 m; its door to the yard by the mast.
      id: 'generator-room',
      position: [12, 0, 16.23],
      footprint: [7, 5],
      storeys: [
        room(GEN_H, {
          back: [through(5.5, 1.3)],
          // West (x from the north end): the yard door.
          left: [{ ...leaf(1.93, 'generator-yard', 1.1), awning: true }],
          right: [glazed(2.07)],
          // North: a louvred vent.
          front: [
            {
              kind: 'window',
              x: 3,
              width: 1.5,
              sill: 2.4,
              height: 0.6,
              glass: false,
              shutters: 'closed',
              bars: false,
            },
          ],
        }),
      ],
      roof: rcc(0.5),
      paint: CREAM,
    },
    {
      // The corridor: the main door in its west end, the rooms off its south side.
      id: 'corridor',
      position: [10, 0, 5.77],
      footprint: [15, 2],
      storeys: [
        room(LOW_H, {
          // West (x from the north end): the station's door.
          left: [
            {
              kind: 'door',
              x: 0.45,
              width: 1.1,
              awning: true,
              door: { id: 'station', state: 'closed', hinge: 'left', creak: 0.9 },
            },
          ],
          // North (x from the east end): into the hall.
          front: [through(8.7, 1.4)],
          // South (x from the west end): the studio, the control room, the office, the library.
          back: [through(1.4), through(5.5), through(8.9), through(12.5)],
          right: [glazed(0.4)],
        }),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
    {
      // The studio: windowless, panelled; the glass in its east wall.
      id: 'studio',
      position: [10, 0, 1.54],
      footprint: [3, 4],
      storeys: [
        room(
          LOW_H,
          {
            front: [leaf(0.6, 'studio', 0.9, 'right')],
            right: [glassOpening(0.8)],
          },
          { inside: 'wood' },
        ),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
    {
      // The control room: the glass in its west wall, a window south.
      id: 'control-room',
      position: [13.23, 0, 1.54],
      footprint: [4, 4],
      storeys: [
        room(LOW_H, {
          front: [doorway(0.73)],
          left: [glassOpening(1.2)],
          back: [glazed(1.97)],
        }),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
    {
      // The station manager's office.
      id: 'office',
      position: [17.46, 0, 1.54],
      footprint: [4, 4],
      storeys: [
        room(LOW_H, {
          front: [leaf(1.56, 'office')],
          back: [glazed(1.44)],
        }),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
    {
      // The record library.
      id: 'library',
      position: [21.69, 0, 1.54],
      footprint: [3, 4],
      storeys: [
        room(LOW_H, {
          front: [doorway(1.19)],
          right: [glazed(1.06)],
        }),
      ],
      roof: rcc(0.6),
      paint: CREAM,
    },
  ],
  pieces: PIECES,
  props: [
    ...PROPS.map((p) => ({ ...p, interior: isInside(p.position) })),
    // The studio's window between the two walls (its own room's neither): drawn with the rooms.
    {
      id: 'studio-glass',
      asset: 'mdl/studio-glass-01',
      position: [13.115, 0.95, 3.34],
      yawDeg: 90,
      interior: true,
    },
  ],
  // Dead since 1986: every lamp off until the generator runs.
  lights: [
    { id: 'hall-1', kind: 'tube', position: [13.5, 4.75, 12], on: false },
    { id: 'hall-2', kind: 'tube', position: [18.5, 4.75, 12], on: false },
    { id: 'generator-1', kind: 'bulb', position: [15.5, 3.4, 18.7], on: false },
    { id: 'control-1', kind: 'bulb', position: [15.2, 3.2, 3.5], on: false },
    { id: 'studio-1', kind: 'bulb', position: [11.5, 3.2, 3.34], on: false },
    {
      id: 'on-air',
      kind: 'bulb',
      position: [11.95, 2.35, 6.0],
      color: '#ff2a1a',
      intensity: 15,
      rangeM: 2.5,
      on: false,
      interior: true,
    },
    { id: 'office-1', kind: 'bulb', position: [19.5, 3.2, 3.5], on: false },
    { id: 'corridor-1', kind: 'bulb', position: [17.5, 3.25, 6.77], on: false },
    { id: 'library-1', kind: 'bulb', position: [23.2, 3.2, 3.5], on: false },
    {
      id: 'yard-1',
      kind: 'bulb',
      position: [-6.02, 7.2, 4.78],
      intensity: 260,
      rangeM: 24,
      on: false,
      interior: false,
    },
  ],
  markers: {
    // On the road before the gate, facing it (P16.3).
    gate: { position: [-40.84, 0, -13.98], yawDeg: -109 },
    // Outside the wicket, facing it.
    wicket: { position: [-37.53, 0, -18.34], yawDeg: -109 },
    // The yard's middle, facing the station.
    yard: { position: [-6, 0, -4], yawDeg: -124 },
    'station-door': { position: [8.7, 0, 6.77], yawDeg: -90 },
    'transmitter-hall': { position: [15.6, F, 9.2], yawDeg: 180 },
    transmitter: { position: [20.75, F, 12.4], yawDeg: -90 },
    'generator-room': { position: [12.8, F, 18.75], yawDeg: -90 },
    // At the crank boss, facing it (the generator's east end).
    generator: { position: [16.95, F, GEN.z], yawDeg: 90 },
    // Before the plinth under the day-tank, facing its filler (up over the alternator).
    'fuel-tank': { position: [atGen(0.45, 0, 0)[0], F, 19.45], yawDeg: 180 },
    'control-room': { position: [16.05, F, 4.9], yawDeg: 90 },
    // In the control room at the glass (its north half, clear of the desk), facing through it to
    // her chair: where the boy sees his mother.
    glass: { position: [13.8, F, 3.95], yawDeg: 76 },
    studio: { position: [10.7, F, 4.85], yawDeg: -43 },
    mic: { position: [10.75, F, 3.3], yawDeg: -90 },
    // Her chair at the microphone: the floor under its seat, facing the glass (a marker's yaw: a
    // figure whose front is +z stands at yaw + 180, i.e. 90).
    sharda: { position: [11.3, F, 3.34], yawDeg: -90 },
    office: { position: [19.45, F, 4.8], yawDeg: 0 },
    // Just outside the railing's south opening, facing the mast.
    'ladder-foot': { position: [0, 0, 9.3], yawDeg: 180 },
    // Resting spots: the engineer's desk, the workbench, the mixing desk's script rest, the studio
    // table, the manager's desk, the library's shelf.
    'collectible-1': { position: [12.45, 0.77, 8.85], yawDeg: 10 },
    'collectible-2': { position: [13.4, 0.88, 16.95], yawDeg: -15 },
    'collectible-3': { position: [13.955, 0.75, 3.1], yawDeg: 80 },
    'collectible-4': { position: [12.25, 0.77, 2.95], yawDeg: 95 },
    'collectible-5': { position: [18.95, 0.77, 2.95], yawDeg: 170 },
    'collectible-6': { position: [24.0, 1.2, 5.32], yawDeg: 185 },
  },
  // The starting handle, on the bench under its empty hook.
  items: [
    { id: 'crank', item: 'item:crank-handle', position: [14.25, 0.88, 16.85], yawDeg: 90 },
    // P17.4 (orchestrator): Night 5's papers at the resting spots (`content/documents/night5.ts`):
    // the night's log on the engineer's desk, the announcer's resignation on the manager's, and
    // the 1986 envelope on the studio table where she read it.
    {
      id: 'transmitter-log',
      document: 'doc:transmitter-log',
      position: [12.45, 0.77, 8.85],
      yawDeg: 10,
    },
    {
      id: 'announcer-letter',
      document: 'doc:announcer-letter',
      position: [18.95, 0.77, 2.95],
      yawDeg: 170,
    },
    {
      id: 'envelope-1986',
      document: 'doc:envelope-1986',
      position: [12.25, 0.77, 2.95],
      yawDeg: 95,
    },
  ],
  hideSpots: [
    { id: 'almirah', kind: 'almirah', position: [21.075, F, 4.3], yawDeg: -90 },
    { id: 'water-tank', kind: 'water-tank', position: [-11, 0, 15], yawDeg: 180 },
  ],
  interactables: [
    // The HT switch's red grip (the prop's (0.435, 1.6, 0.2) turned −90°).
    { id: 'transmitter', kind: 'transmitter', position: [21.525, 1.62, 12.435], yawDeg: -90 },
    { id: 'engineer-tape', kind: 'tape-player', position: [12.62, 0.85, 8.5], yawDeg: 10 },
    // The crank boss on the left flywheel's hub; the day-tank's filler cap.
    { id: 'generator', kind: 'generator', position: atGen(-0.71, 0, 0.82), yawDeg: 90 },
    { id: 'fuel-tank', kind: 'fuel-tank', position: atGen(0.45, 0.62, 2.135), yawDeg: 180 },
    { id: 'mic', kind: 'mic', position: [12.05, 1.07, 3.22], yawDeg: -90 },
  ],
  colliders: [
    // The railing round the mast's foot (x ±4.5, z 10…18.5), open on the south x −1…1.
    { center: [-2.75, 0.6, 10], half: [1.75, 0.6, 0.05], surface: 'tin' },
    { center: [2.75, 0.6, 10], half: [1.75, 0.6, 0.05], surface: 'tin' },
    { center: [4.5, 0.6, 14.25], half: [0.05, 0.6, 4.25], surface: 'tin' },
    { center: [-4.5, 0.6, 14.25], half: [0.05, 0.6, 4.25], surface: 'tin' },
    { center: [0, 0.6, 18.5], half: [4.5, 0.6, 0.05], surface: 'tin' },
  ],
  decals: DECALS,
};

export const RELAY_STATION_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
