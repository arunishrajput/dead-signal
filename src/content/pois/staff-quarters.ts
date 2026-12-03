import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The relay station's staff quarters (P17.4; GDD §3, §4 Night 5, §6.2, §13): a stepped row of four
 * single-storey type-II quarters on the uphill side of the service road below the station, each
 * with a verandah on wooden posts under a tin lean-to, lime-washed in fading blues and greens under
 * rusted tin gables. From the west: a quarter shut up long before 1986 (its door locked, its
 * shutters closed), **the Negis'** (the front room: a cot, the shelf where the radio stood, a steel
 * almirah, Mohan's garlanded photograph, his lineman's kit on a hook, a calendar at August 1986, the
 * key shelf by the door with the station's key on it; behind it the inner room, its doorframe
 * carrying Vikram's height marks toward the front room, a cot and a trunk; beside it the kitchen,
 * the two-in-one on its shelf), the Pandes' (Lakshmi's radio on a shelf, a cot, a table) and the
 * Ranas'. Behind the row a tin shed (junk, a woodpile, a jerrycan of diesel), a clothesline; a
 * hand-pump by the road. No power: every lamp registered off.
 *
 * **Frame:** the POI's (unturned: local = world − (40, 690)), the pad at 113.2 m, flat over x
 * −24…24, z −24…28. `road:ridge-service` runs through it, (38.3, −19.1) → (2.5, −1.2) → (−12.2,
 * 5.1) → (−27.5, 9.7), 4.5 m wide with 1.5 m shoulders: every verandah stands at least 5 m north of
 * its centreline; a pole of its line stands south of it at (−9.35, −1.27). Buildings at yaw 0
 * (fronts south are their `back` walls, whose `x` runs from the west end), one per room, the
 * Negis' three back to back (outside faces touching) with frameless openings through both walls
 * between them. Rooms: `negi-home-0`, `negi-inner-0`, `negi-kitchen-0`, `pande-home-0`,
 * `rana-home-0`, `shed-0`. Props are filed under one material, `wood` (props-relay.py).
 */

type V3 = [number, number, number];
type Props = NonNullable<PoiPrefabInput['props']>;
type Pieces = NonNullable<PoiPrefabInput['pieces']>;

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const F = 0.02;
const H = 2.9;
const VERANDAH_TOP = 0.05;
const POST_TOP = 2.45;

const wash = (color: string) => ({ color, peel: 0.3, inside: '#d9d5c6' });
const NEGI = wash('#8fb0bf');
const PANDE = wash('#9fb49a');
const RANA = wash('#a6bdc8');
const SHUT = wash('#a3a996');
const gable = { style: 'tin' as const, shape: 'gable' as const, pitchDeg: 18, overhangM: 0.3 };

const window = (x: number, shutters: 'open' | 'closed' = 'open', width = 0.9) => ({
  kind: 'window' as const,
  x,
  width,
  sill: 0.9,
  height: 1.0,
  glass: false,
  shutters,
  bars: false,
});
const leaf = (x: number, id: string, state: 'closed' | 'locked' = 'closed') => ({
  kind: 'door' as const,
  x,
  width: 0.9,
  door: { id, state, hinge: 'left' as const, creak: 0.9 },
});
const through = (x: number, width = 0.9, frame = false) => ({
  kind: 'door' as const,
  x,
  width,
  frame,
  door: { state: 'none' as const },
});

/** A quarter's room: one storey of 2.9 m. */
const storey = (openings: Record<string, unknown[]>, enterable = true) => ({
  height: H,
  enterable,
  reverb: 'room' as const,
  openings,
});

/** A verandah before a front wall (z0 its front edge): a slab, three posts, a tin lean-to. */
function verandah(id: string, x0: number, x1: number, z0: number, zWall: number): Pieces {
  const depth = r4(zWall - z0);
  const posts = [x0 + 0.15, (x0 + x1) / 2, x1 - 0.15];
  return [
    {
      id: `${id}-verandah`,
      spec: { kind: 'slab', width: r4(x1 - x0), depth, thickness: 0.3 },
      position: [x0, VERANDAH_TOP, z0],
    },
    ...posts.map((x, i) => ({
      id: `${id}-post-${i + 1}`,
      spec: {
        kind: 'pillar' as const,
        height: r4(POST_TOP - VERANDAH_TOP),
        size: 0.12,
        slot: 'wood' as const,
      },
      position: [r4(x), VERANDAH_TOP, r4(z0 + 0.12)] as V3,
    })),
    {
      id: `${id}-roof`,
      spec: {
        kind: 'roof',
        style: 'tin',
        shape: 'lean-to',
        width: r4(x1 - x0 + 0.2),
        depth: r4(zWall - z0 - 0.06),
        pitchDeg: 12,
        overhang: 0.2,
        infill: 'none',
      },
      position: [r4(x0 - 0.1), POST_TOP, r4(z0 + 0.06)],
    },
  ];
}

const PIECES: Pieces = [
  // Stone sills across the two walls' depth in the Negis' inner doorways.
  {
    id: 'sill-inner',
    spec: { kind: 'slab', width: 0.9, depth: 0.46, thickness: 0.1 },
    position: [-15.25, 0.05, 17.685],
  },
  {
    id: 'sill-kitchen',
    spec: { kind: 'slab', width: 0.46, depth: 1.0, thickness: 0.1 },
    position: [-12.885, 0.05, 14.35],
  },
  ...verandah('shut', -24.115, -17.885, 14.2, 15.685),
  ...verandah('negi', -16.885, -9.425, 12.2, 13.685),
  ...verandah('pande', -8.425, -2.195, 9.8, 11.285),
  ...verandah('rana', -1.195, 5.035, 7.4, 8.885),
];

const PROPS: Props = [
  // ── The Negis' front room ──
  { id: 'negi-cot', asset: 'mdl/charpai-relay-01', position: [-16.17, F, 15.6], yawDeg: 90 },
  { id: 'negi-almirah', asset: 'mdl/almirah-post-01', position: [-13.135, F, 16.9], yawDeg: -90 },
  // The shelf where the radio stood (its runner empty), the photograph, the lineman's kit.
  {
    id: 'radio-shelf',
    asset: 'mdl/wall-shelf-01',
    position: [-16.0, 1.4, 17.685],
    yawDeg: 180,
    collider: 'none',
  },
  {
    id: 'photograph',
    asset: 'mdl/photo-frame-01',
    position: [-13.7, 1.75, 17.685],
    yawDeg: 180,
    collider: 'none',
  },
  {
    id: 'lineman-tools',
    asset: 'mdl/lineman-tools-01',
    position: [-16.655, 1.75, 14.55],
    yawDeg: 90,
    collider: 'none',
  },
  {
    id: 'key-shelf',
    asset: 'mdl/key-shelf-01',
    position: [-12.885, 1.45, 14.12],
    yawDeg: -90,
    collider: 'none',
  },
  // The doorframe into the inner room: its casing and the height marks, toward the front room.
  {
    id: 'height-marks',
    asset: 'mdl/height-marks-01',
    position: [-14.8, F, 17.685],
    yawDeg: 180,
    collider: 'none',
  },
  // ── The inner room ──
  { id: 'inner-cot', asset: 'mdl/charpai-relay-01', position: [-14.2, F, 20.4] },
  { id: 'inner-trunk', asset: 'mdl/tin-trunk-relay-01', position: [-16.2, F, 18.9], yawDeg: 90 },
  // ── The kitchen: the two-in-one on its shelf ──
  { asset: 'mdl/wall-shelf-01', position: [-9.655, 1.3, 15.3], yawDeg: -90, collider: 'none' },
  { asset: 'mdl/wall-shelf-01', position: [-9.655, 1.75, 15.3], yawDeg: -90, collider: 'none' },
  {
    id: 'two-in-one',
    asset: 'mdl/two-in-one-02',
    position: [-9.755, 1.3, 15.4],
    yawDeg: -90,
    collider: 'none',
  },
  { asset: 'mdl/stool-wood-01', position: [-11.2, F, 15.6], yawDeg: 20 },
  // ── The Pandes' front room: Lakshmi's radio on its shelf, her stool before it ──
  { asset: 'mdl/wall-shelf-01', position: [-6.5, 1.3, 16.285], yawDeg: 180, collider: 'none' },
  {
    id: 'pande-radio',
    asset: 'mdl/radio-relay-01',
    position: [-6.5, 1.3, 16.18],
    yawDeg: 180,
    collider: 'none',
  },
  { asset: 'mdl/stool-wood-01', position: [-6.5, F, 15.35] },
  { asset: 'mdl/charpai-relay-01', position: [-7.7, F, 13.9], yawDeg: 90 },
  { id: 'pande-table', asset: 'mdl/table-wood-01', position: [-3.6, F, 14.8], yawDeg: 90 },
  // ── The Ranas' front room ──
  { asset: 'mdl/charpai-relay-01', position: [4.25, F, 11.6], yawDeg: 90 },
  { asset: 'mdl/bench-wood-01', position: [1.9, F, 13.6] },
  { asset: 'mdl/stool-wood-01', position: [0.2, F, 11.0], yawDeg: -30 },
  // ── The shed: junk, the woodpile, sacks, a trunk ──
  {
    id: 'woodpile',
    asset: 'mdl/woodpile-01',
    position: [-4.5, F, 20.85],
    box: { center: [0, 0.45, 0], half: [0.95, 0.45, 0.6] },
  },
  { asset: 'mdl/sacks-relay-01', position: [-5.3, F, 19.3], yawDeg: 90 },
  { asset: 'mdl/tin-trunk-relay-01', position: [-3.6, F, 19.0], yawDeg: -90 },
  // ── Outside: the verandahs' seats, the hand-pump by the road, the clothesline behind ──
  { asset: 'mdl/bench-wood-01', position: [-3.2, VERANDAH_TOP, 10.8] },
  { asset: 'mdl/bench-wood-01', position: [0.4, VERANDAH_TOP, 8.4] },
  { asset: 'mdl/charpai-relay-01', position: [3.6, VERANDAH_TOP, 8.0] },
  { id: 'hand-pump', asset: 'mdl/hand-pump-relay-01', position: [-8.9, 0, 10.4], yawDeg: 180 },
  { id: 'clothesline', asset: 'mdl/clothesline-01', position: [-14.0, 0, 22.6], collider: 'none' },
];

/** Room boxes (x0, z0, x1, z1): props inside draw with the interior. */
const ROOMS: readonly (readonly [number, number, number, number])[] = [
  [-16.77, 13.8, -12.77, 17.8],
  [-16.77, 18.03, -12.77, 21.03],
  [-12.54, 13.8, -9.54, 16.8],
  [-8.31, 11.4, -2.31, 16.4],
  [-1.08, 9.0, 4.92, 14.0],
  [-6, 18.5, -3, 21.5],
];

function isInside(p: readonly number[]): boolean {
  const [x = 0, , z = 0] = p;
  return ROOMS.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
}

/** A name plate by a door, on the wall outside (a south face at `z`). */
const nameplate = (id: string, x: number, z: number, text: string) => ({
  id,
  kind: 'board' as const,
  position: [x, 1.75, z] as V3,
  yawDeg: 180,
  sizeM: [0.3, 0.11] as [number, number],
  paint: '#e8e2cf',
  lines: [{ text, size: 0.72 }],
});

const input: PoiPrefabInput = {
  id: 'prefab:staff-quarters',
  poi: 'poi:staff-quarters',
  buildings: [
    {
      // Shut up long before 1986: its door locked (no key), its shutters closed.
      id: 'shut',
      position: [-24, 0, 15.8],
      footprint: [6, 5],
      storeys: [
        storey(
          {
            back: [window(0.8, 'closed'), leaf(2.45, 'shut', 'locked'), window(4.3, 'closed')],
            left: [window(2.0, 'closed')],
          },
          false,
        ),
      ],
      roof: gable,
      paint: SHUT,
    },
    {
      // The Negis' front room.
      id: 'negi-home',
      position: [-16.77, 0, 13.8],
      footprint: [4, 4],
      storeys: [
        storey({
          // South (x from the west end): a window, the door, a window.
          back: [window(0.35, 'open', 0.8), leaf(1.6, 'negi'), window(2.9, 'closed', 0.8)],
          // North (x from the east end): into the inner room (the height marks' casing a prop).
          front: [through(1.58)],
          // East (x from the south end): the doorway into the kitchen.
          right: [through(0.6, 0.9, true)],
        }),
      ],
      roof: gable,
      paint: NEGI,
    },
    {
      // Their inner room, behind the front room.
      id: 'negi-inner',
      position: [-16.77, 0, 18.03],
      footprint: [4, 3],
      storeys: [
        storey({
          back: [through(1.52)],
          front: [window(1.73, 'closed', 1.0)],
        }),
      ],
      roof: gable,
      paint: NEGI,
    },
    {
      // Their kitchen, beside the front room.
      id: 'negi-kitchen',
      position: [-12.54, 0, 13.8],
      footprint: [3, 3],
      storeys: [
        storey({
          back: [window(1.04, 'open', 0.8)],
          // West (x from the north end): the way from the front room.
          left: [through(1.4, 1.1)],
          front: [window(1.0, 'closed', 0.7)],
        }),
      ],
      roof: gable,
      paint: NEGI,
    },
    {
      // The Pandes'.
      id: 'pande-home',
      position: [-8.31, 0, 11.4],
      footprint: [6, 5],
      storeys: [
        storey({
          back: [window(0.7), leaf(2.46, 'pande'), window(4.3, 'closed')],
          right: [window(2.0, 'closed')],
        }),
      ],
      roof: gable,
      paint: PANDE,
    },
    {
      // The Ranas'.
      id: 'rana-home',
      position: [-1.08, 0, 9.0],
      footprint: [6, 5],
      storeys: [
        storey({
          back: [window(0.7, 'closed'), leaf(2.46, 'rana'), window(4.3)],
          right: [window(2.0)],
        }),
      ],
      roof: gable,
      paint: RANA,
    },
    {
      // The tin shed behind the row.
      id: 'shed',
      position: [-6, 0, 18.5],
      footprint: [3, 3],
      storeys: [
        {
          height: 2.3,
          enterable: true,
          reverb: 'room',
          plinth: false,
          outside: 'tin',
          inside: 'tin',
          openings: { back: [leaf(1.0, 'shed')] },
        },
      ],
      roof: { style: 'tin', shape: 'lean-to', pitchDeg: 10, overhangM: 0.25, eaves: 'front' },
      paint: { color: '#7d7468', peel: 0 },
    },
  ],
  pieces: PIECES,
  props: PROPS.map((p) => ({ ...p, interior: isInside(p.position) })),
  // Dead since 1986.
  lights: [
    { id: 'negi-home-1', kind: 'bulb', position: [-14.8, 2.7, 15.8], on: false },
    { id: 'negi-inner-1', kind: 'bulb', position: [-14.8, 2.7, 19.6], on: false },
    { id: 'negi-kitchen-1', kind: 'bulb', position: [-11.0, 2.7, 15.3], on: false },
    { id: 'pande-home-1', kind: 'bulb', position: [-5.3, 2.7, 13.9], on: false },
    { id: 'rana-home-1', kind: 'bulb', position: [1.9, 2.7, 11.5], on: false },
    { id: 'shed-1', kind: 'bulb', position: [-4.5, 2.1, 20.0], on: false },
  ],
  markers: {
    // On the road before the row, facing it.
    entrance: { position: [-6, 0, 3], yawDeg: 180 },
    // On their verandah before the door, facing it.
    'negi-door': { position: [-14.72, VERANDAH_TOP, 12.9], yawDeg: 180 },
    'negi-home': { position: [-14.0, F, 14.6], yawDeg: 180 },
    // A metre before the marks on the west jamb, facing them.
    'height-marks': { position: [-15.33, F, 16.68], yawDeg: 180 },
    'negi-inner': { position: [-14.8, F, 19.1], yawDeg: 0 },
    'negi-kitchen': { position: [-11.6, F, 15.8], yawDeg: -90 },
    'pande-home': { position: [-5.4, F, 12.4], yawDeg: 180 },
    shed: { position: [-4.55, F, 19.2], yawDeg: 180 },
    // Resting spots: the Negis' shelf, the inner room's trunk, the kitchen's upper shelf, the
    // Pandes' table.
    'collectible-1': { position: [-16.0, 1.4, 17.6], yawDeg: 180 },
    'collectible-2': { position: [-16.2, 0.42, 18.9], yawDeg: 90 },
    'collectible-3': { position: [-9.76, 1.75, 15.1], yawDeg: -90 },
    'collectible-4': { position: [-3.6, 0.77, 14.6], yawDeg: 80 },
  },
  items: [
    // Their father's station keys on the shelf by the door; a jerrycan of diesel in the shed.
    { id: 'gate-key', item: 'item:key-relay-gate', position: [-12.935, 1.45, 14.12], yawDeg: -90 },
    { id: 'diesel', item: 'item:diesel', position: [-4.3, F, 19.45], yawDeg: 30 },
    // P17.4 (orchestrator): Mohan's last letter on the Negis' shelf (tale 20).
    { id: 'mohan-letter', document: 'doc:mohan-letter', position: [-16.0, 1.4, 17.6], yawDeg: 180 },
  ],
  hideSpots: [
    { id: 'almirah-home', kind: 'almirah', position: [-13.135, F, 16.9], yawDeg: -90 },
    { id: 'under-charpai-home', kind: 'under-charpai', position: [-14.2, F, 20.4], yawDeg: 0 },
    { id: 'woodpile', kind: 'woodpile', position: [-4.5, F, 20.85], yawDeg: 180 },
  ],
  interactables: [
    // At the marks scratched across the west jamb (its face 26 mm off the wall).
    { id: 'height-marks', kind: 'height-marks', position: [-15.33, 1.22, 17.655], yawDeg: 180 },
    { id: 'birthday-tape', kind: 'tape-player', position: [-9.765, 1.42, 15.4], yawDeg: -90 },
    { id: 'radio', kind: 'radio', position: [-6.5, 1.42, 16.17], yawDeg: 180 },
  ],
  decals: [
    {
      id: 'quarters-board',
      kind: 'board',
      position: [-24.115, 1.8, 18.3],
      yawDeg: -90,
      sizeM: [1.6, 0.5],
      paint: '#e7e1cc',
      lines: [
        { text: 'जन वाणी कर्मचारी आवास', size: 0.48 },
        { text: 'JAN VANI STAFF QUARTERS', size: 0.3 },
      ],
    },
    nameplate('negi-plate', -14.07, 13.685, 'मोहन नेगी'),
    nameplate('pande-plate', -5.65, 11.285, 'पांडे'),
    nameplate('rana-plate', 1.55, 8.885, 'राणा'),
    {
      id: 'calendar-negi',
      kind: 'calendar',
      position: [-12.885, 1.7, 15.85],
      yawDeg: -90,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'lamp',
      month: '1986-08',
      lines: [{ text: 'बिष्ट रेडियो सर्विस · कालाघाट', size: 0.9 }],
      interior: true,
    },
  ],
};

export const STAFF_QUARTERS_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
