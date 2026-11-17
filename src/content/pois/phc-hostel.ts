import { KIT } from '../buildings/kit';
import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Primary Health Centre and the girls' school hostel (P16.5; GDD §2.3, §4 Night 2, §6.2, §8.2,
 * §10, §13, §14): the compound where Kalaghat's cholera of August 1986 was fought with no saline.
 * On the north side of a yard at the end of the PHC lane, the PHC: a row of lime-washed rooms in
 * government pale green under one slate roof, a verandah on white pillars along their front, its
 * board over the doctor's door. The cholera ward (nine iron beds in two rows, empty drip stands,
 * empty saline crates stacked by the door, the nurse's table, a dying tube light), the doctor's room
 * (desk, phone, almirah, a calendar stopped at August 1986), the records room (file racks, almirahs,
 * one table with the file left out) and the dispensary (shelves of bottles behind its counter
 * window). Behind it, across the back yard (a water tank, a woodpile, a hand-pump), the morgue: a
 * windowless outbuilding of grey stone, one heavy door, three cement slabs under sheets, a drain,
 * a dead bulb; the Pishach come in from the dark behind it. Across the yard from the PHC, the
 * hostel: two storeys of faded pink under slate, a wooden balcony; the classroom below (desks facing
 * a blackboard with "श्रावण" chalked on it), the dormitory above by an outside stair (charpais, tin
 * trunks, slippers by the beds); beside it the bell tower, its bell in the belfry and, in the room
 * at its foot, a row of children's slippers by the steps. Grim, but dignified: nobody is shown
 * suffering, the slabs carry only a sheet's folds, the children are only their slippers.
 *
 * **Frame:** the POI isn't turned, so local = world − (−420, 150): +x east, +z north, y 0 the pad
 * (natural ground, flat out past 45 m; the forest from ~52 m). The lane comes in from local
 * (+45, −11) and ends at the centre, where `?spawn=phc-hostel` stands: its last 45 m and a 6 m
 * turning circle are kept clear. The PHC's rooms are separate buildings (a room is one storey's
 * box), turned 180° so their fronts face the yard, their walls back to back 0.23 m apart (outside
 * faces touching); each opens on the verandah, the ward also on the back yard. Rooms: the ward
 * `hall`, the doctor's room, the records room, the dispensary, the classroom `room`, the dormitory
 * `hall`, the morgue and the tower's foot `stepwell` (bare stone and cement, ringing).
 */

type V3 = [number, number, number];
type Props = NonNullable<PoiPrefabInput['props']>;
type Pieces = NonNullable<PoiPrefabInput['pieces']>;

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const WALL = KIT.dims.wallM;
const HALF = WALL / 2;

// ── The plan (POI-local metres; extents are wall centrelines) ─────────────────────────────────

/** The PHC's rooms, east → west: front (south) wall on z 6.5, back on z 12.5, 3.3 m storeys. */
const PHC = { z0: 6.5, z1: 12.5, height: 3.3, floor: 0.02 } as const;
const DISPENSARY = { x0: -9, x1: -6 } as const;
const DOCTOR = { x0: -13.23, x1: -9.23 } as const;
const RECORDS = { x0: -16.46, x1: -13.46 } as const;
const WARD = { x0: -27.69, x1: -16.69 } as const;
/** The verandah: a slab (top 0.05) from the pillars' line to the front walls' outside face. */
const VERANDAH = { x0: -27.92, x1: -5.77, z0: 4.0, z1: r4(PHC.z0 - HALF), top: 0.05 } as const;
const PILLAR = { z: 4.2, size: 0.25, top: 2.7 } as const;
const PILLAR_X = [-27.65, -24.05, -20.45, -16.85, -13.25, -9.65, -6.05] as const;

/** The morgue across the back yard: thick grey stone, its door to the yard (south). */
const MORGUE = { x0: -21, x1: -15, z0: 22, z1: 27, height: 2.8, wall: 0.3 } as const;

/** The hostel across the forecourt: front (north) wall on z −6.5; storeys 3.2 and 3.0 m. */
const HOSTEL = { x0: -24, x1: -12, z0: -13.5, z1: -6.5, ground: 3.2, upper: 3.0 } as const;
/** The dormitory's floor (the first floor slab's top). */
const DORM_Y = HOSTEL.ground;

/** The bell tower west of the hostel: 3 × 3 m; its foot room, a blind storey, the belfry. */
const TOWER = { x0: -28.5, x1: -25.5, z0: -11, z1: -8, foot: 3.4, mid: 3.4, belfry: 2.6 } as const;
const BELFRY_Y = TOWER.foot + TOWER.mid;
const BELL_BEAM_Y = r4(BELFRY_Y + TOWER.belfry - 0.35);

/** Ward beds (x centres): heads to the front wall in the front row, to the back wall behind. */
const WARD_FRONT_X = [-26.6, -24.6, -22.6, -20.6] as const;
const WARD_BACK_X = [-26.6, -24.6, -22.6, -20.6, -18.6] as const;
const BED_FRONT_Z = 7.64;
const BED_BACK_Z = 11.36;

/** Dormitory charpais (x centres), long side along z, in two rows against the long walls. */
const DORM_X = [-23, -20.8, -18.6, -16.4] as const;
const COT_FRONT_Z = -7.62;
const COT_BACK_Z = -12.38;

/** Classroom desks (table x, z): three rows facing the blackboard on the west wall. */
const DESKS: readonly (readonly [number, number])[] = [
  [-21, -8.4],
  [-21, -11.6],
  [-18.5, -8.4],
  [-18.5, -11.6],
  [-16, -8.4],
  [-16, -11.6],
];

/** Openings on a wall: a window `width` wide at `x`. */
const window = (x: number, extra: Record<string, unknown> = {}) => ({
  kind: 'window' as const,
  x,
  width: 1,
  bars: true,
  shutters: 'open' as const,
  ...extra,
});

/** A door at `x` with its own id; creaky, closed, never locked. */
const door = (x: number, id: string, width = 0.95, hinge: 'left' | 'right' = 'right') => ({
  kind: 'door' as const,
  x,
  width,
  door: { id, state: 'closed' as const, hinge, creak: 0.9 },
});

/** The belfry's open arch, one in each wall. */
const ARCH = {
  kind: 'window' as const,
  x: 0.7,
  width: 1.6,
  sill: 0.75,
  height: 1.6,
  glass: false,
  shutters: 'none' as const,
  bars: false,
};

const PHC_PAINT = { color: '#a7b79a', peel: 0.5, inside: '#dfe2d4' } as const;
/** The hostel's lime-wash: a deeper pink than the bazaar's, so it still reads faded and grimed. */
const HOSTEL_PAINT = { color: '#cf8f90', peel: 0.4, inside: '#d6dbdc' } as const;

/** One of the PHC's rooms: turned 180° (front to the yard), the footprint x0 … x1 × z 6.5 … 12.5. */
function phcRoom(
  id: string,
  room: { readonly x0: number; readonly x1: number },
  openings: NonNullable<
    NonNullable<PoiPrefabInput['buildings']>[number]['storeys'][number]['openings']
  >,
  reverb: 'room' | 'hall' = 'room',
) {
  return {
    id,
    // Turned 180°: the footprint's (0, 0) corner is its north-east one.
    position: [room.x1, 0, PHC.z1] as V3,
    yawDeg: 180,
    footprint: [Math.round(room.x1 - room.x0), Math.round(PHC.z1 - PHC.z0)] as [number, number],
    storeys: [{ height: PHC.height, enterable: true, reverb, openings }],
    // A flat slab under the row's one slate gable (`phc-roof`).
    roof: { style: 'rcc' as const, parapet: 0 },
    paint: PHC_PAINT,
  };
}

/** A ward bed: the front row's heads to the front wall (foot north), the back row's to the back. */
const bed = (x: number, front: boolean) => ({
  asset: 'mdl/hospital-bed-01',
  position: [x, PHC.floor, front ? BED_FRONT_Z : BED_BACK_Z] as V3,
  yawDeg: front ? 0 : 180,
});

/** A charpai in the dormitory, its long side along z. */
const cot = (x: number, front: boolean, id?: string) => ({
  ...(id ? { id } : {}),
  asset: 'mdl/charpai-01',
  position: [x, DORM_Y, front ? COT_FRONT_Z : COT_BACK_Z] as V3,
  yawDeg: 90,
});

const pillar = (x: number, i: number) => ({
  id: `pillar-${i + 1}`,
  spec: {
    kind: 'pillar' as const,
    height: r4(PILLAR.top - VERANDAH.top),
    size: PILLAR.size,
    slot: 'paint' as const,
  },
  position: [x, VERANDAH.top, PILLAR.z] as V3,
  paint: { color: '#e2dfd2', peel: 0.45 },
});

/** The pieces: the verandah, the PHC's roof, the tower's stair and hatch, the bell's beam, a drain. */
const PIECES: Pieces = [
  {
    id: 'verandah',
    spec: {
      kind: 'slab',
      width: r4(VERANDAH.x1 - VERANDAH.x0),
      depth: r4(VERANDAH.z1 - VERANDAH.z0),
      thickness: 0.3,
    },
    position: [VERANDAH.x0, VERANDAH.top, VERANDAH.z0],
  },
  // A slate lean-to from the pillars (low edge) up to the front walls, under the main eaves.
  {
    id: 'verandah-roof',
    spec: {
      kind: 'roof',
      style: 'slate',
      shape: 'lean-to',
      width: r4(VERANDAH.x1 - VERANDAH.x0 + 0.26),
      depth: r4(VERANDAH.z1 - (PILLAR.z - PILLAR.size / 2)),
      pitchDeg: 12,
      overhang: 0.2,
      infill: 'none',
    },
    position: [r4(VERANDAH.x0 - 0.13), PILLAR.top, r4(PILLAR.z - PILLAR.size / 2)],
  },
  ...PILLAR_X.map(pillar),
  // One slate gable over the whole row, on the rooms' flat slabs (wall tops 3.3, slabs 0.15).
  {
    id: 'phc-roof',
    spec: {
      kind: 'roof',
      style: 'slate',
      shape: 'gable',
      width: r4(DISPENSARY.x1 - WARD.x0),
      depth: PHC.z1 - PHC.z0,
      pitchDeg: 24,
      overhang: 0.45,
      infill: 'paint',
    },
    position: [WARD.x0, r4(PHC.height + KIT.dims.slabM), PHC.z0],
    paint: PHC_PAINT,
  },
  // The tower's foot: a steep timber stair up the east wall to a hatch in the ceiling.
  {
    id: 'tower-stair',
    spec: { kind: 'stairs', width: 0.7, rise: 2.4, run: 2.0, steps: 12, slot: 'wood' },
    position: [r4(TOWER.x1 - HALF), 0.02, -8.3],
    yawDeg: 180,
    interior: true,
  },
  {
    id: 'tower-hatch',
    spec: { kind: 'slab', width: 0.7, depth: 0.8, thickness: 0.04, top: 'wood', bottom: 'wood' },
    position: [r4(TOWER.x1 - HALF - 0.7), r4(TOWER.foot - KIT.dims.slabM), -10.86],
    interior: true,
  },
  // The bell's beam across the belfry.
  {
    id: 'bell-beam',
    spec: {
      kind: 'wall',
      width: r4(TOWER.x1 - TOWER.x0 - WALL),
      height: 0.15,
      thickness: 0.15,
      plinth: false,
      outside: 'wood',
      inside: 'wood',
    },
    position: [r4(TOWER.x0 + HALF), BELL_BEAM_Y, -9.5],
  },
  // The morgue's floor drain: an iron grate.
  {
    id: 'drain',
    spec: { kind: 'slab', width: 0.3, depth: 0.3, thickness: 0.01, top: 'metal', bottom: 'metal' },
    position: [-18.15, 0.03, 23.7],
    interior: true,
  },
];

const PROPS: Props = [
  // ── The ward ──
  ...WARD_FRONT_X.map((x) => bed(x, true)),
  ...WARD_BACK_X.map((x) => bed(x, false)),
  // Drip stands at the heads of four beds, hanging nothing.
  { asset: 'mdl/drip-stand-01', position: [-25.95, PHC.floor, 7.05], yawDeg: 12 },
  { asset: 'mdl/drip-stand-01', position: [-21.95, PHC.floor, 7.05], yawDeg: -20 },
  { asset: 'mdl/drip-stand-01', position: [-23.95, PHC.floor, 11.95], yawDeg: 40 },
  { asset: 'mdl/drip-stand-01', position: [-19.25, PHC.floor, 11.95], yawDeg: 5 },
  // The empty saline crates stacked in the corner by the door.
  { asset: 'mdl/saline-crate-01', position: [-17.05, PHC.floor, 7.0], yawDeg: 90 },
  { asset: 'mdl/saline-crate-01', position: [-17.05, PHC.floor, 7.66], yawDeg: 90 },
  { asset: 'mdl/saline-crate-01', position: [-17.06, 0.32, 7.02], yawDeg: 92 },
  { asset: 'mdl/saline-crate-01', position: [-17.05, 0.32, 7.65], yawDeg: 88 },
  { asset: 'mdl/saline-crate-01', position: [-17.07, 0.62, 7.3], yawDeg: 78 },
  // The nurse's table against the east wall, her stool.
  { id: 'nurse-table', asset: 'mdl/table-wood-01', position: [-17.45, PHC.floor, 9.8], yawDeg: 90 },
  { asset: 'mdl/stool-wood-01', position: [-18.15, PHC.floor, 9.85], yawDeg: 10 },
  // The ward's transistor on the nurse's table: what the patients listened to at night.
  {
    id: 'ward-radio',
    asset: 'mdl/radio-transistor-01',
    position: [-17.45, 0.77, 10.1],
    yawDeg: -90,
    collider: 'none',
  },
  // ── The doctor's room ──
  { id: 'doctor-desk', asset: 'mdl/table-wood-01', position: [-11.25, PHC.floor, 10.9] },
  {
    id: 'phone',
    asset: 'mdl/phone-rotary-01',
    position: [-10.85, 0.77, 10.85],
    collider: 'none',
  },
  { asset: 'mdl/stool-wood-01', position: [-11.25, PHC.floor, 11.65] },
  { asset: 'mdl/stool-wood-01', position: [-11.3, PHC.floor, 10.15], yawDeg: 15 },
  { asset: 'mdl/almirah-steel-01', position: [-9.6, PHC.floor, 8.6], yawDeg: -90 },
  { asset: 'mdl/bench-wood-01', position: [-12.9, PHC.floor, 8.8], yawDeg: 90 },
  // ── The records room ──
  { id: 'file-rack', asset: 'mdl/file-rack-01', position: [-15.7, PHC.floor, 12.15], yawDeg: 180 },
  { asset: 'mdl/file-rack-01', position: [-14.3, PHC.floor, 12.15], yawDeg: 180 },
  { asset: 'mdl/file-rack-01', position: [-16.12, PHC.floor, 10.4], yawDeg: 90 },
  {
    id: 'almirah',
    asset: 'mdl/almirah-steel-01',
    position: [-13.83, PHC.floor, 10.0],
    yawDeg: -90,
  },
  { asset: 'mdl/almirah-steel-01', position: [-13.83, PHC.floor, 11.0], yawDeg: -90 },
  { id: 'file-table', asset: 'mdl/table-wood-01', position: [-15.0, PHC.floor, 8.6] },
  // ── The dispensary ──
  { asset: 'mdl/table-wood-01', position: [-8.25, PHC.floor, 7.0] },
  { asset: 'mdl/stool-wood-01', position: [-8.2, PHC.floor, 7.75], yawDeg: -8 },
  { asset: 'mdl/shelf-wood-01', position: [-8.1, PHC.floor, 12.2], yawDeg: 180 },
  { asset: 'mdl/shelf-wood-01', position: [-6.85, PHC.floor, 12.2], yawDeg: 180 },
  { asset: 'mdl/shelf-wood-01', position: [-6.29, PHC.floor, 9.5], yawDeg: -90 },
  ...([0.531, 0.941, 1.351] as const).flatMap((y, i) => [
    {
      asset: 'mdl/medicine-bottles-01',
      position: [-8.1, y, 12.21] as V3,
      yawDeg: i === 1 ? 0 : 180,
      collider: 'none' as const,
    },
    {
      asset: 'mdl/medicine-bottles-01',
      position: [-6.85, y, 12.21] as V3,
      yawDeg: i === 2 ? 0 : 180,
      collider: 'none' as const,
    },
  ]),
  {
    asset: 'mdl/medicine-bottles-01',
    position: [-6.3, 0.941, 9.45],
    yawDeg: -90,
    collider: 'none',
  },
  // ── The verandah: benches where the sick waited, a charpai one was carried in on, empty crates
  // by the dispensary's window. ──
  { asset: 'mdl/bench-wood-01', position: [-24.6, VERANDAH.top, 6.1] },
  { asset: 'mdl/bench-wood-01', position: [-14.35, VERANDAH.top, 6.1] },
  { asset: 'mdl/charpai-01', position: [-21.5, VERANDAH.top, 5.0] },
  { asset: 'mdl/saline-crate-01', position: [-9.35, VERANDAH.top, 4.75], yawDeg: 8 },
  { asset: 'mdl/saline-crate-01', position: [-9.33, 0.35, 4.76], yawDeg: -4 },
  // ── The back yard ──
  {
    id: 'water-tank',
    asset: 'mdl/water-tank-01',
    position: [-24.0, 0, 17.0],
    box: { center: [0, 0.65, 0], half: [0.6, 0.65, 0.6] },
  },
  {
    id: 'woodpile',
    asset: 'mdl/woodpile-01',
    position: [-11.5, 0, 18.5],
    yawDeg: 90,
    box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
  },
  { asset: 'mdl/hand-pump-01', position: [-13.2, 0, 14.4], yawDeg: 180 },
  // ── The morgue: three slabs, heads to the back wall ──
  { asset: 'mdl/morgue-slab-01', position: [-19.4, 0.02, 25.75], yawDeg: 180 },
  { id: 'morgue-slab', asset: 'mdl/morgue-slab-01', position: [-18.0, 0.02, 25.75], yawDeg: 180 },
  { asset: 'mdl/morgue-slab-01', position: [-16.6, 0.02, 25.68], yawDeg: 0 },
  // ── The classroom: desks and benches facing the board, the teacher's table ──
  ...DESKS.flatMap(([x, z]) => [
    { asset: 'mdl/table-wood-01', position: [x, 0.02, z] as V3, yawDeg: 90 },
    { asset: 'mdl/bench-wood-01', position: [r4(x + 0.55), 0.02, z] as V3, yawDeg: 90 },
  ]),
  { id: 'teacher-table', asset: 'mdl/table-wood-01', position: [-22.6, 0.02, -10.0], yawDeg: 90 },
  { asset: 'mdl/stool-wood-01', position: [-23.3, 0.02, -10.1], yawDeg: 80 },
  // ── The dormitory: charpais, tin trunks at their feet, slippers by them ──
  cot(DORM_X[0], true),
  cot(DORM_X[1], true),
  cot(DORM_X[2], true),
  cot(DORM_X[3], true),
  cot(DORM_X[0], false, 'charpai'),
  cot(DORM_X[1], false),
  cot(DORM_X[2], false),
  cot(DORM_X[3], false),
  { asset: 'mdl/tin-trunk-01', position: [DORM_X[0], DORM_Y, -8.85], yawDeg: 180 },
  { asset: 'mdl/tin-trunk-01', position: [DORM_X[2], DORM_Y, -8.85], yawDeg: 180 },
  { id: 'trunk', asset: 'mdl/tin-trunk-01', position: [DORM_X[1], DORM_Y, -11.15] },
  // The warden's transistor on a trunk.
  {
    id: 'hostel-radio',
    asset: 'mdl/radio-transistor-01',
    position: [DORM_X[2], r4(DORM_Y + 0.4), -8.85],
    yawDeg: 180,
    collider: 'none',
  },
  { asset: 'mdl/tin-trunk-01', position: [DORM_X[3], DORM_Y, -11.15] },
  ...(
    [
      [-22.3, -8.3, 8],
      [-20.15, -8.25, -14],
      [-17.75, -8.35, 20],
      [-22.35, -11.7, 172],
      [-19.95, -11.75, 195],
      [-15.75, -11.65, 168],
    ] as const
  ).map(([x, z, yaw]) => ({
    asset: 'mdl/slippers-01',
    position: [x, DORM_Y, z] as V3,
    yawDeg: yaw,
    collider: 'none' as const,
  })),
  // ── The bell tower: the bell in the belfry; the slippers by the steps below ──
  {
    id: 'bell',
    asset: 'mdl/school-bell-01',
    position: [-27.0, BELL_BEAM_Y, -9.5],
    collider: 'none',
  },
  {
    id: 'slippers',
    asset: 'mdl/slippers-row-01',
    position: [-26.55, 0.02, -9.75],
    yawDeg: 90,
    collider: 'none',
  },
];

/** Inner boxes (x0, z0, x1, z1, y0, y1) of every room: its props draw with the interior. */
const ROOMS: readonly (readonly [number, number, number, number, number, number])[] = [
  ...[DISPENSARY, DOCTOR, RECORDS, WARD].map(
    (r) => [r.x0, PHC.z0, r.x1, PHC.z1, -1, PHC.height] as const,
  ),
  [MORGUE.x0, MORGUE.z0, MORGUE.x1, MORGUE.z1, -1, MORGUE.height],
  [HOSTEL.x0, HOSTEL.z0, HOSTEL.x1, HOSTEL.z1, -1, HOSTEL.ground + HOSTEL.upper],
  [TOWER.x0, TOWER.z0, TOWER.x1, TOWER.z1, -1, TOWER.foot],
];

function isInside(p: readonly number[]): boolean {
  const [x = 0, y = 0, z = 0] = p;
  return ROOMS.some(
    ([x0, z0, x1, z1, y0, y1]) => x > x0 && x < x1 && z > z0 && z < z1 && y > y0 && y < y1,
  );
}

const input: PoiPrefabInput = {
  id: 'prefab:phc-hostel',
  poi: 'poi:phc-hostel',
  buildings: [
    // ── The PHC: four rooms in a row (front-wall x from each room's west end) ──
    phcRoom('dispensary', DISPENSARY, {
      // The counter window (a barred hatch, no glass) and the door.
      front: [window(0.25, { sill: 0.95, height: 0.75, glass: false }), door(1.75, 'dispensary')],
      // The east wall (x from the south): a window past the side shelf.
      left: [window(4.0)],
    }),
    phcRoom('doctor', DOCTOR, {
      front: [window(0.3, { width: 0.8 }), door(1.5, 'doctor', 1), window(2.9, { width: 0.8 })],
      back: [window(1.5)],
    }),
    phcRoom('records', RECORDS, {
      front: [door(0.3, 'records'), window(1.75, { width: 0.9, shutters: 'closed' })],
    }),
    phcRoom(
      'ward',
      WARD,
      {
        // Windows between the front row's beds; the door at the east end (the crates' corner).
        front: [window(1.6), window(3.6), window(5.6), door(8.3, 'ward', 1.1)],
        // Back (x from the east end): the door to the yard in the corner, windows between beds.
        back: [door(0.3, 'ward-back'), window(2.41), window(4.41), window(6.41), window(8.41)],
        // The west end (x from the north): a window over the aisle.
        right: [window(2.4)],
      },
      'hall',
    ),
    // ── The morgue: windowless coursed stone, cement inside, one heavy door to the yard ──
    {
      id: 'morgue',
      position: [MORGUE.x1, 0, MORGUE.z1],
      yawDeg: 180,
      footprint: [MORGUE.x1 - MORGUE.x0, MORGUE.z1 - MORGUE.z0],
      storeys: [
        {
          height: MORGUE.height,
          thickness: MORGUE.wall,
          enterable: true,
          reverb: 'stepwell',
          plinth: false,
          outside: 'slate',
          inside: 'concrete',
          openings: {
            front: [
              {
                kind: 'door',
                x: 2.45,
                width: 1.1,
                door: { id: 'morgue', state: 'closed', hinge: 'right', creak: 1 },
              },
            ],
          },
        },
      ],
      roof: { style: 'rcc', parapet: 0.2 },
      paint: { color: '#8e8c86', peel: 0.2, inside: '#5f5e59' },
    },
    // ── The hostel (front-wall x from the east end; back-wall x from the west end) ──
    {
      id: 'hostel',
      position: [HOSTEL.x0, 0, HOSTEL.z0],
      footprint: [HOSTEL.x1 - HOSTEL.x0, HOSTEL.z1 - HOSTEL.z0],
      storeys: [
        {
          // The classroom.
          height: HOSTEL.ground,
          enterable: true,
          reverb: 'room',
          openings: {
            front: [
              door(1.2, 'classroom', 1, 'left'),
              window(3.2, { width: 1.2 }),
              window(5.6, { width: 1.2 }),
              window(8.0, { width: 1.2 }),
              window(10.4, { width: 1.2 }),
            ],
            back: [
              window(2.0, { width: 1.2, shutters: 'closed' }),
              window(4.6, { width: 1.2 }),
              window(7.2, { width: 1.2, shutters: 'closed' }),
              window(9.6, { width: 1.2 }),
            ],
          },
        },
        {
          // The dormitory: wooden floor, windows between the cots, a doorway onto the balcony, the
          // door at the top of the outside stair (east wall, x from the south end).
          height: HOSTEL.upper,
          enterable: true,
          floor: 'wood',
          reverb: 'hall',
          openings: {
            front: [
              window(1.5, { bars: false }),
              { kind: 'door', x: 5.05, width: 0.9, door: { state: 'none' } },
              window(7.2, { bars: false }),
              window(9.4, { bars: false, shutters: 'closed' }),
            ],
            back: [
              window(1.6, { bars: false }),
              window(3.8, { bars: false, shutters: 'closed' }),
              window(6.0, { bars: false }),
              window(9.5, { bars: false }),
            ],
            right: [door(4.3, 'dormitory', 0.9)],
            left: [window(3.0, { bars: false, shutters: 'closed' })],
          },
        },
      ],
      roof: { style: 'slate' },
      paint: HOSTEL_PAINT,
      balconies: [{ storey: 1, edge: 'front', x: 4, width: 3, depth: 1, railing: 'wood' }],
      // Up the east wall from its south end to the dormitory's door.
      stairs: [{ storey: 0, edge: 'right', x: 0.3, climbs: 'left' }],
    },
    // ── The bell tower (front-wall x from the east end) ──
    {
      id: 'tower',
      position: [TOWER.x0, 0, TOWER.z0],
      footprint: [TOWER.x1 - TOWER.x0, TOWER.z1 - TOWER.z0],
      storeys: [
        {
          height: TOWER.foot,
          enterable: true,
          reverb: 'stepwell',
          openings: { front: [door(1.05, 'bell-tower', 0.9, 'left')] },
        },
        {
          height: TOWER.mid,
          openings: {
            front: [window(1.25, { width: 0.5, sill: 1.0, height: 0.7, shutters: 'closed' })],
          },
        },
        {
          // The belfry: an open arch each side.
          height: TOWER.belfry,
          openings: {
            front: [ARCH],
            back: [ARCH],
            left: [ARCH],
            right: [ARCH],
          },
        },
      ],
      roof: { style: 'slate', pitchDeg: 30, overhangM: 0.3 },
      paint: { ...HOSTEL_PAINT, inside: '#c9c4b8' },
    },
  ],
  pieces: PIECES,
  props: PROPS.map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    // Only the ward's last tube still burns, dying: it flickers in the ward's windows across the
    // forecourt. The rest are dead, registered off so a script may bring one back: the verandah's
    // bulb over the doctor's door too (lit, its shadow map alone cost ~35 scene-pass draws inside
    // the ward and the dormitory, over WebGL High's 300).
    { id: 'ward-tube', kind: 'tube', position: [-22.2, 3.15, 9.5], flicker: 0.9 },
    {
      id: 'verandah-bulb',
      kind: 'bulb',
      position: [-11.23, 2.78, 5.6],
      flicker: 0.45,
      intensity: 30,
      rangeM: 6,
      on: false,
      interior: false,
    },
    { id: 'doctor-bulb', kind: 'bulb', position: [-11.23, 3.0, 9.5], on: false },
    { id: 'records-bulb', kind: 'bulb', position: [-14.96, 3.0, 9.5], on: false },
    { id: 'dispensary-bulb', kind: 'bulb', position: [-7.5, 3.0, 9.5], on: false },
    { id: 'morgue-bulb', kind: 'bulb', position: [-18.0, 2.5, 24.5], on: false },
    { id: 'classroom-bulb', kind: 'bulb', position: [-18.0, 2.85, -10.0], on: false },
    { id: 'dormitory-bulb', kind: 'bulb', position: [-18.0, r4(DORM_Y + 2.7), -10.0], on: false },
  ],
  markers: {
    // On the verandah before the doctor's door (under the board), facing it.
    entrance: { position: [-11.23, VERANDAH.top, 5.0], yawDeg: 180 },
    // Inside the ward's door, facing down the ward between the beds.
    ward: { position: [-18.84, PHC.floor, 7.5], yawDeg: 90 },
    doctor: { position: [-11.23, PHC.floor, 8.2], yawDeg: 180 },
    records: { position: [-15.7, PHC.floor, 7.2], yawDeg: 180 },
    // At the records table, facing the file left out on it (the table's top 0.77, centre z 8.6).
    'vikram-file': { position: [-15.0, PHC.floor, 7.75], yawDeg: 180 },
    yard: { position: [-18.0, 0, 17.25], yawDeg: 180 },
    'morgue-door': { position: [-18.0, 0, 20.8], yawDeg: 180 },
    morgue: { position: [-18.0, PHC.floor, 23.0], yawDeg: 180 },
    // Behind the morgue, in its shadow from the yard's middle, 12–14 m from its door; the way to
    // the yard is round its sides.
    'pack-1': { position: [-20.5, 0, 32.5], yawDeg: 0 },
    'pack-2': { position: [-18.0, 0, 34.5], yawDeg: 0 },
    'pack-3': { position: [-15.5, 0, 32.5], yawDeg: 0 },
    classroom: { position: [-14.0, 0.02, -10.0], yawDeg: 90 },
    dormitory: { position: [-14.3, DORM_Y, -10.0], yawDeg: 90 },
    'bell-tower': { position: [-27.75, 0.02, -9.9], yawDeg: -90 },
    // Resting spots: the nurse's table, the doctor's desk, the teacher's table, a dormitory trunk.
    'collectible-1': { position: [-17.45, 0.77, 9.6], yawDeg: 0 },
    'collectible-2': { position: [-11.6, 0.77, 10.8], yawDeg: 0 },
    'collectible-3': { position: [-22.6, 0.77, -9.7], yawDeg: 0 },
    'collectible-4': { position: [DORM_X[1], r4(DORM_Y + 0.4), -11.15], yawDeg: 0 },
  },
  // P16.5, P16.7: Vikram's file on the records room's table, the saline telegram on the doctor's
  // desk, the ward register on the nurse's table, the hostel's roll on the teacher's table.
  items: [
    { id: 'vikram-file', document: 'doc:vikram-file', position: [-15.0, 0.79, 8.5], yawDeg: 175 },
    {
      id: 'saline-telegram',
      document: 'doc:saline-telegram',
      position: [-11.6, 0.77, 10.8],
      yawDeg: 10,
    },
    { id: 'ward-register', document: 'doc:ward-register', position: [-17.45, 0.77, 9.6] },
    { id: 'hostel-roll', document: 'doc:hostel-roll', position: [-22.6, 0.77, -9.7], yawDeg: 85 },
  ],
  hideSpots: [
    {
      id: 'under-charpai',
      kind: 'under-charpai',
      position: [DORM_X[0], DORM_Y, COT_BACK_Z],
      yawDeg: 90,
    },
    { id: 'almirah', kind: 'almirah', position: [-13.83, PHC.floor, 10.0], yawDeg: -90 },
    // Crouched behind it on the PHC's side, away from the morgue.
    { id: 'water-tank', kind: 'water-tank', position: [-24.0, 0, 17.0], yawDeg: 180 },
  ],
  interactables: [
    { id: 'phone', kind: 'phone', position: [-10.85, 0.84, 10.85] },
    { id: 'files', kind: 'files', position: [-15.7, 1.1, 11.9], yawDeg: 180 },
    { id: 'morgue-slab', kind: 'slab', position: [-18.0, 0.95, 25.75], yawDeg: 180 },
  ],
  decals: [
    // Outside: the PHC's board over the doctor's door, the rooms' boards, a health poster; the
    // hostel's board.
    {
      id: 'phc-board',
      kind: 'board',
      position: [-11.23, 2.6, r4(PHC.z0 - HALF)],
      yawDeg: 180,
      sizeM: [3.4, 0.5],
      paint: '#e6dfc9',
      lines: [
        { text: 'प्राथमिक स्वास्थ्य केंद्र · कालाघाट', size: 0.52 },
        { text: 'PRIMARY HEALTH CENTRE', size: 0.3 },
      ],
    },
    {
      id: 'dispensary-board',
      kind: 'board',
      position: [-6.78, 2.42, r4(PHC.z0 - HALF)],
      yawDeg: 180,
      sizeM: [1.0, 0.26],
      paint: '#e6dfc9',
      lines: [
        { text: 'औषधालय', size: 0.58 },
        { text: 'DISPENSARY', size: 0.3 },
      ],
    },
    {
      id: 'records-board',
      kind: 'board',
      position: [-15.69, 2.42, r4(PHC.z0 - HALF)],
      yawDeg: 180,
      sizeM: [1.0, 0.26],
      paint: '#e6dfc9',
      lines: [
        { text: 'अभिलेख कक्ष', size: 0.58 },
        { text: 'RECORDS', size: 0.3 },
      ],
    },
    {
      id: 'ward-board',
      kind: 'board',
      position: [-18.84, 2.42, r4(PHC.z0 - HALF)],
      yawDeg: 180,
      sizeM: [1.1, 0.26],
      paint: '#e6dfc9',
      lines: [
        { text: 'सामान्य वार्ड', size: 0.58 },
        { text: 'GENERAL WARD', size: 0.3 },
      ],
    },
    {
      id: 'cholera-poster',
      kind: 'poster',
      position: [-20.3, 1.45, r4(PHC.z0 - HALF)],
      yawDeg: 180,
      sizeM: [0.55, 0.8],
      paint: '#2b4d5c',
      art: 'tea',
      lines: [
        { text: 'हैज़ा से बचें', size: 0.36 },
        { text: 'पानी उबालकर पिएँ', size: 0.17 },
        { text: 'प्रा. स्वा. केंद्र · कालाघाट', size: 0.13 },
      ],
    },
    {
      id: 'hostel-board',
      kind: 'board',
      position: [-18.0, 2.62, r4(HOSTEL.z1 + HALF)],
      sizeM: [4.4, 0.5],
      paint: '#e3dcc6',
      lines: [
        { text: 'राजकीय बालिका छात्रावास · कालाघाट', size: 0.55 },
        { text: "GOVT. GIRLS' HOSTEL · KALAGHAT", size: 0.3 },
      ],
    },
    // Inside: the ward's visiting hours, the doctor's calendar stopped at August 1986, the
    // classroom's blackboard and its calendar.
    {
      id: 'visiting-hours',
      kind: 'board',
      position: [r4(WARD.x0 + HALF), 2.0, 11.3],
      yawDeg: 90,
      sizeM: [0.9, 0.36],
      paint: '#e6dfc9',
      lines: [
        { text: 'मरीज़ों से मिलने का समय', size: 0.45 },
        { text: 'शाम ४ से ६ बजे', size: 0.35 },
      ],
      interior: true,
    },
    {
      id: 'calendar-doctor',
      kind: 'calendar',
      position: [r4(DOCTOR.x1 - HALF), 1.7, 10.6],
      yawDeg: -90,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lotus',
      month: '1986-08',
      lines: [{ text: 'कुमाऊँ मेडिकल हॉल · कालाघाट', size: 0.9 }],
      interior: true,
    },
    {
      id: 'blackboard',
      kind: 'board',
      position: [r4(HOSTEL.x0 + HALF), 1.5, -10.0],
      yawDeg: 90,
      sizeM: [2.4, 1.15],
      paint: '#24382d',
      lines: [
        { text: 'हिंदी · कक्षा ३', size: 0.14 },
        { text: 'श्रावण', size: 0.56 },
        { text: 'वर्षा ऋतु', size: 0.16 },
      ],
      interior: true,
    },
    {
      id: 'calendar-classroom',
      kind: 'calendar',
      position: [-17.5, 1.75, r4(HOSTEL.z0 + HALF)],
      sizeM: [0.4, 0.6],
      art: 'sun',
      month: '1986-08',
      lines: [{ text: 'बिष्ट रेडियो सर्विस · कालाघाट', size: 0.9 }],
      interior: true,
    },
  ],
};

export const PHC_HOSTEL_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
