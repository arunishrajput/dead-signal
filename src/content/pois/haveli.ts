import { KIT } from '../buildings/kit';
import type { PoiPrefab, PoiPrefabInput, PrefabEdge } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Rawat Haveli (P17.1; GDD §2.3, §3, §4 Night 3, §6.2, §8.1, §10, §13, §14): the house where
 * the Rawats kept their pact with the Vetala from 1902, one name a year written in a ledger in a
 * locked room; where Kamini found the ledger in 1979 and the house gave away her daughter's name;
 * where Dinesh Rawat has hidden for eleven years behind a barricaded door. A Kumaoni hill haveli of
 * about 1880 round two courtyards: coursed grey stone below, faded ochre lime-wash above, carved
 * wooden frames, slate roofs. From the drive (west) a tall gateway with a wooden jharokha on each
 * face opens through a stone passage into the **outer court** (the men's): on its north the
 * **baithak**, the portrait hall (a takht with bolsters, a hookah, the Rawats in gilt frames with
 * their eyes scratched out, under the largest the brass plaque of Thakur Hari Singh Rawat and the
 * famine of 1902), on its south the **servants' room**, in its corner the stair up to the wooden
 * **gallery** that runs along the north range over a pillared verandah: the upstairs corridor, onto
 * which open the closed room over the outer court, **Dinesh's room** (barricaded, its windows
 * pasted over with newspaper, a lantern burning low: the only light upstairs) and the far room. A
 * screen wall's doorway leads into the **inner court** (the zenana's): **Kamini's room** (her
 * carved bed, the empty cradle, her clouded mirror, a tin trunk), the **zenana room** (an almirah),
 * the **kitchen** (the chulha with its pot of dal burnt black, places laid for a meal and one more
 * than sat to it, the cassette player on the shelf) and, behind its combination lock, the
 * **prayer room**: windowless stone, a plain niche with cold brass lamps and no image, one oil lamp
 * burning that nobody lit, the pact ledger open on its lectern with the payal beside it, the
 * Thakur's reel-to-reel on a low table, an iron safe, red cloth. Past the kitchen yard (its
 * woodpile) the back gate opens onto the **terrace** over the spur's south-east face, its parapet
 * open where the stone stair (`content/pois/baoli.ts`) goes down the bank to the baoli. Mostly
 * dark, nothing tidied since 1986; grand, cold and dignified (GDD §14): nothing worse than
 * scratched eyes.
 *
 * **Frame:** the POI isn't turned: local = world − (620, 260), +x east, +z north, y 0 the pad
 * (natural, 40.22 m, flat to x 45 and outside 30 m of the baoli's centre at (40, −40), where the
 * bank falls 18.5 m). `road:haveli-drive` comes in from the WSW and ends at the origin (the
 * `?spawn=haveli` point): x < 7.85 is kept clear before the gate. Every building is a room (or two,
 * a storey each) at yaw 0 or 180; walls 0.3 m (`T`), ground storeys 3.4 m (`G`), upper 3.0 m;
 * neighbouring buildings stand with their walls' outside faces together. Openings and balconies are
 * given by the world side they're on and their centre along it (`side`, `at`). Nothing stands
 * within 31 m of the baoli's centre (the terrace's parapet at 31.0). Slots: `slate` (coursed stone,
 * roofs, flags), `paint` (the upper storeys, the rooms' wash), `wood` (frames, leaves, the gallery),
 * `concrete` (sills, slab edges): no glass, bars or plinths. Rooms: `gateway-0`, `servants-0`,
 * `baithak-0` (`hall`), `baithak-1` (the room over the outer court), `kamini-0` (Kamini's room),
 * `kamini-1` (Dinesh's room), `zenana-0`, `zenana-1` (the far room), `kitchen-0`, `prayer-0`
 * (`stepwell`: bare stone).
 */

type V3 = [number, number, number];
type Pieces = NonNullable<PoiPrefabInput['pieces']>;
type Props = NonNullable<PoiPrefabInput['props']>;
type BuildingIn = NonNullable<PoiPrefabInput['buildings']>[number];
type StoreyIn = BuildingIn['storeys'][number];
type OpeningIn = NonNullable<NonNullable<StoreyIn['openings']>['back']>[number];

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const T = 0.3;
const H = T / 2;
/** Ground and upper storeys; floors (a ground floor's slab top). */
const G = 3.4;
const U = 3.0;
const FL = 0.02;
/** The upper floor (the first-floor slab's top), the gallery's floor. */
const UP = G;

// ── World sides → building edges ──────────────────────────────────────────────────────────────

type Side = 'south' | 'north' | 'east' | 'west';
type Yaw = 0 | 180;
/** A footprint by its world extents (wall centrelines). */
type Plan = { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number };

const EDGE: Readonly<Record<Side, Readonly<Record<Yaw, PrefabEdge>>>> = {
  south: { 0: 'back', 180: 'front' },
  north: { 0: 'front', 180: 'back' },
  east: { 0: 'right', 180: 'left' },
  west: { 0: 'left', 180: 'right' },
};

/**
 * Where an opening `width` wide centred at `at` (x on a south or north wall, z on an east or west
 * wall) starts along its wall. The wall's start corner is the same at yaw 0 and 180 for a side:
 * the south wall runs east from the SW corner, the north wall west from the NE, the east wall
 * north from the SE, the west wall south from the NW.
 */
function xOn(p: Plan, side: Side, at: number, width: number): number {
  const a = at - width / 2;
  const b = at + width / 2;
  switch (side) {
    case 'south':
      return r4(a - p.x0);
    case 'north':
      return r4(p.x1 - b);
    case 'east':
      return r4(a - p.z0);
    case 'west':
      return r4(p.z1 - b);
  }
}

type Hole = Omit<OpeningIn, 'x' | 'width'> & { readonly at: number; readonly width: number };
type Floor = Omit<StoreyIn, 'openings'> & { readonly holes?: Partial<Record<Side, Hole[]>> };

function building(
  id: string,
  p: Plan,
  yaw: Yaw,
  storeys: readonly Floor[],
  rest: Pick<BuildingIn, 'roof' | 'paint'> & {
    readonly balconies?: readonly {
      storey: number;
      side: Side;
      at: number;
      width: number;
      depth: number;
    }[];
  },
): BuildingIn {
  const w = Math.round(p.x1 - p.x0);
  const d = Math.round(p.z1 - p.z0);
  return {
    id,
    position: yaw === 0 ? [p.x0, 0, p.z0] : [p.x1, 0, p.z1],
    yawDeg: yaw,
    footprint: [w, d],
    storeys: storeys.map(({ holes, ...s }) => {
      const openings: Partial<Record<PrefabEdge, OpeningIn[]>> = {};
      for (const [side, list] of Object.entries(holes ?? {}) as [Side, Hole[]][]) {
        openings[EDGE[side][yaw]] = list.map(({ at, width, ...o }) => ({
          ...o,
          x: xOn(p, side, at, width),
          width,
        })) as OpeningIn[];
      }
      return { ...s, openings };
    }),
    roof: rest.roof,
    paint: rest.paint,
    balconies: (rest.balconies ?? []).map((b) => ({
      storey: b.storey,
      edge: EDGE[b.side][yaw],
      x: xOn(p, b.side, b.at, b.width),
      width: b.width,
      depth: b.depth,
      railing: 'wood' as const,
    })),
  };
}

/** A window with a carved wooden frame, no glass or bars; its leaves folded open or shut. */
const win = (at: number, extra: Partial<Hole> = {}): Hole => ({
  kind: 'window',
  at,
  width: 1,
  glass: false,
  bars: false,
  shutters: 'open',
  ...extra,
});
const shut = (at: number, extra: Partial<Hole> = {}): Hole =>
  win(at, { shutters: 'closed', ...extra });
/** A door with its leaf: closed and creaking unless said. */
const door = (
  at: number,
  id: string,
  width = 0.95,
  hinge: 'left' | 'right' = 'left',
  state: 'closed' | 'locked' = 'closed',
  height = 2.1,
): Hole => ({ kind: 'door', at, width, height, door: { id, state, hinge, creak: 0.95 } });
/** A leafless doorway. */
const gap = (at: number, width = 1, height = 2.2): Hole => ({
  kind: 'door',
  at,
  width,
  height,
  door: { state: 'none' },
});

// ── The plan (POI-local metres, wall centrelines) ─────────────────────────────────────────────

const GATEWAY: Plan = { x0: 8, z0: 0, x1: 13, z1: 5 };
const SERVANTS: Plan = { x0: 13, z0: -4, x1: 23, z1: 0 };
const BAITHAK: Plan = { x0: 13, z0: 11, x1: 23, z1: 17 };
const KAMINI: Plan = { x0: 23.3, z0: 11, x1: 29.3, z1: 17 };
const ZENANA: Plan = { x0: 29.6, z0: 11, x1: 35.6, z1: 17 };
const KITCHEN: Plan = { x0: 23.3, z0: -5, x1: 29.3, z1: 0 };
const PRAYER: Plan = { x0: 35.9, z0: 0, x1: 39.9, z1: 4 };
const PRAYER_H = 3.2;

/** The courts' flags (between walls' faces): the outer x 13.15…23.0, the inner 23.3…35.75. */
const OUTER = { x0: r4(GATEWAY.x1 + H), x1: 23.0, z0: H, z1: r4(BAITHAK.z0 - H) } as const;
const INNER = { x0: 23.3, x1: 35.75, z0: H, z1: r4(BAITHAK.z0 - H) } as const;
/** The screen wall between the courts. */
const SCREEN_X = 23.15;
/** The gallery: its floor from its parapet to the north range's face, the stair at its west end. */
const GALLERY = { x0: OUTER.x0, x1: INNER.x1, z0: 9.35, z1: OUTER.z1 } as const;
const STAIR = { x0: OUTER.x0, x1: r4(OUTER.x0 + 1.1), z0: 4.25 } as const;
/** The gallery's posts (0.2 m square) and the slate lean-to they carry. */
const POST_Z = 9.47;
const POST_TOP = 5.85;
const POST_X = [14.55, 17.7, 20.85, SCREEN_X, 26.3, 29.45, 32.6, 35.6] as const;
/** The terrace over the bank: flags from the kitchen and yard walls to the parapet. */
const TERRACE = { x0: 24, x1: 44, z0: -9, z1: r4(KITCHEN.z0 - H), top: 0.05 } as const;
/** Where the baoli's stair meets the terrace: the parapet's gap (baoli x −5.1…−3.1). */
const STAIR_GAP = { x0: 34.9, x1: 36.9 } as const;

/** The upper floor's ochre over coursed stone; the rooms' old cream wash. */
const OCHRE = { color: '#c08d54', peel: 0.28, inside: '#dccfb2' } as const;

/** Inner boxes of every building (x0, z0, x1, z1, y top): what's inside draws with the interior. */
const ROOMS: readonly (readonly [Plan, number])[] = [
  [GATEWAY, G],
  [SERVANTS, G],
  [BAITHAK, G + U],
  [KAMINI, G + U],
  [ZENANA, G + U],
  [KITCHEN, G],
  [PRAYER, PRAYER_H],
];
function isInside(p: readonly number[]): boolean {
  const [x = 0, y = 0, z = 0] = p;
  return ROOMS.some(([r, top]) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && y < top);
}

// ── Free pieces ───────────────────────────────────────────────────────────────────────────────

type Slot = 'stone' | 'slate' | 'paint' | 'wood' | 'concrete';

/**
 * An axis-aligned free wall from (a…b) along x at z, or along z at x, its outside facing `out`
 * (the kit's −z face: weathered and wet; the other face stays dry), its doorways centred at `at`.
 */
function wall(
  id: string,
  along: 'x' | 'z',
  fixed: number,
  a: number,
  b: number,
  out: Side,
  o: {
    height: number;
    thickness?: number;
    y?: number;
    slot?: Slot;
    holes?: readonly Hole[];
  },
): Pieces[number] {
  const t = o.thickness ?? T;
  // Dry-stone walls (P18.7: `slate` is a roof's tiles and read as square blocks here).
  const slot = o.slot ?? 'stone';
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const y = o.y ?? 0;
  // Going east (out south), west (out north), north (out east) or south (out west).
  const frame =
    along === 'x'
      ? out === 'south'
        ? { position: [lo, y, fixed] as V3, yawDeg: 0, start: lo, dir: 1 }
        : { position: [hi, y, fixed] as V3, yawDeg: 180, start: hi, dir: -1 }
      : out === 'east'
        ? { position: [fixed, y, lo] as V3, yawDeg: -90, start: lo, dir: 1 }
        : { position: [fixed, y, hi] as V3, yawDeg: 90, start: hi, dir: -1 };
  const openings = (o.holes ?? []).map(({ at, width, door: _door, ...rest }) => ({
    ...rest,
    x: r4(frame.dir > 0 ? at - width / 2 - frame.start : frame.start - (at + width / 2)),
    width,
  }));
  return {
    id,
    spec: {
      kind: 'wall',
      width: r4(hi - lo),
      height: o.height,
      thickness: t,
      plinth: false,
      outside: slot,
      inside: slot,
      ...(openings.length ? { openings } : {}),
    },
    position: frame.position,
    yawDeg: frame.yawDeg,
  };
}

/** A flagged slab from (x0, z0) to (x1, z1), its top at `top`. */
function flags(
  id: string,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  top: number,
  thickness = 0.1,
  o: { top?: Slot; bottom?: Slot; outdoor?: boolean; interior?: boolean } = {},
): Pieces[number] {
  return {
    id,
    spec: {
      kind: 'slab',
      width: r4(x1 - x0),
      depth: r4(z1 - z0),
      thickness,
      top: o.top ?? 'slate',
      bottom: o.bottom ?? 'slate',
      outdoor: o.outdoor ?? true,
    },
    position: [x0, top, z0],
    ...(o.interior ? { interior: true } : {}),
  };
}

/** A square wooden post 0.2 m from y0 to y1 (a wall piece: a kit pillar's stone base is brick). */
const post = (id: string, x: number, z: number, y0: number, y1: number): Pieces[number] => ({
  id,
  spec: {
    kind: 'wall',
    width: 0.2,
    height: r4(y1 - y0),
    thickness: 0.2,
    plinth: false,
    outside: 'wood',
    inside: 'wood',
  },
  position: [r4(x - 0.1), y0, z],
});

const PIECES: Pieces = [
  // ── The courts' flags, the terrace ──
  flags('outer-court', OUTER.x0, OUTER.z0, OUTER.x1, OUTER.z1, FL),
  flags('inner-court', INNER.x0, INNER.z0, INNER.x1, INNER.z1, FL),
  flags('terrace', TERRACE.x0, TERRACE.z0, TERRACE.x1, TERRACE.z1, TERRACE.top, 0.2),
  // ── Walls between the buildings ──
  // The front between the gateway and the baithak, taller than a storey: the gallery stair's side.
  wall('front-wall', 'z', GATEWAY.x1, r4(GATEWAY.z1 + H), r4(BAITHAK.z0 - H), 'west', {
    height: 4.6,
  }),
  // The screen wall between the courts, under the gallery, with its doorway.
  wall('screen-wall', 'z', SCREEN_X, H, r4(BAITHAK.z0 - H), 'east', {
    height: r4(UP - 0.15),
    holes: [gap(4.5, 1.6, 2.4)],
  }),
  // The inner court's east side north of the prayer room; its south side over the yard.
  wall('inner-east', 'z', 35.9, r4(PRAYER.z1 + H), r4(BAITHAK.z0 - H), 'west', { height: G }),
  wall('yard-north', 'x', 0, r4(KITCHEN.x1 + H), INNER.x1, 'north', {
    height: G,
    holes: [gap(32.5, 1.6, 2.4)],
  }),
  // The kitchen yard's east and south walls, its back gate onto the terrace.
  wall('yard-east', 'z', PRAYER.x1, r4(-5 + H), -H, 'west', { height: 2.8 }),
  wall('yard-south', 'x', -5, r4(KITCHEN.x1 + H), r4(PRAYER.x1 + H), 'south', {
    height: 2.8,
    holes: [gap(35.9, 1.6, 2.4)],
  }),
  // The terrace's parapet over the bank, open where the stair goes down; and its east end.
  wall('parapet-west', 'x', r4(TERRACE.z0 + 0.175), TERRACE.x0, STAIR_GAP.x0, 'south', {
    height: 0.8,
    thickness: 0.35,
    y: TERRACE.top,
  }),
  wall('parapet-east', 'x', r4(TERRACE.z0 + 0.175), STAIR_GAP.x1, TERRACE.x1, 'south', {
    height: 0.8,
    thickness: 0.35,
    y: TERRACE.top,
  }),
  wall('parapet-end', 'z', r4(TERRACE.x1 - 0.175), TERRACE.z0, TERRACE.z1, 'east', {
    height: 0.8,
    thickness: 0.35,
    y: TERRACE.top,
  }),
  // ── The gallery: the stair up, its floor, its wooden parapet, the posts and its lean-to ──
  {
    id: 'gallery-stair',
    spec: {
      kind: 'stairs',
      width: r4(STAIR.x1 - STAIR.x0),
      rise: r4(UP - FL),
      run: r4(GALLERY.z0 - STAIR.z0),
      steps: 20,
      slot: 'slate',
      outdoor: true,
    },
    position: [STAIR.x0, FL, STAIR.z0],
  },
  flags('gallery', GALLERY.x0, GALLERY.z0, GALLERY.x1, GALLERY.z1, UP, 0.15, {
    top: 'wood',
    bottom: 'wood',
  }),
  wall('gallery-rail', 'x', r4(GALLERY.z0 + 0.04), r4(STAIR.x1 + 0.1), GALLERY.x1, 'south', {
    height: 0.95,
    thickness: 0.08,
    y: UP,
    slot: 'wood',
  }),
  wall('gallery-end', 'z', r4(GALLERY.x1 - 0.04), GALLERY.z0, GALLERY.z1, 'east', {
    height: 0.95,
    thickness: 0.08,
    y: UP,
    slot: 'wood',
  }),
  ...POST_X.map((x, i) => post(`post-${i + 1}`, x, POST_Z, FL, POST_TOP)),
  {
    id: 'gallery-roof',
    spec: {
      kind: 'roof',
      style: 'slate',
      shape: 'lean-to',
      width: r4(GALLERY.x1 - GALLERY.x0 + 0.3),
      depth: r4(GALLERY.z1 - (POST_Z - 0.17)),
      pitchDeg: 12,
      overhang: 0.25,
      infill: 'none',
    },
    position: [r4(GALLERY.x0 - 0.15), POST_TOP, r4(POST_Z - 0.17)],
  },
  // One slate gable over the north range, on its buildings' flat slabs.
  {
    id: 'north-roof',
    spec: {
      kind: 'roof',
      style: 'slate',
      shape: 'gable',
      width: r4(ZENANA.x1 - BAITHAK.x0),
      depth: r4(BAITHAK.z1 - BAITHAK.z0),
      pitchDeg: 24,
      overhang: 0.45,
      infill: 'paint',
      wall: T,
    },
    position: [BAITHAK.x0, r4(G + U + KIT.dims.slabM), BAITHAK.z0],
    paint: OCHRE,
  },
  // ── The prayer room's niche: a stone altar against the east wall, jambs and a lintel ──
  {
    ...wall('altar', 'z', r4(PRAYER.x1 - H - 0.175), 1.4, 2.6, 'west', {
      height: 0.98,
      thickness: 0.35,
      y: FL,
    }),
    interior: true,
  },
  {
    ...wall('niche-south', 'x', 1.46, r4(PRAYER.x1 - H - 0.35), r4(PRAYER.x1 - H), 'north', {
      height: 0.85,
      thickness: 0.12,
      y: 1.0,
    }),
    interior: true,
  },
  {
    ...wall('niche-north', 'x', 2.54, r4(PRAYER.x1 - H - 0.35), r4(PRAYER.x1 - H), 'south', {
      height: 0.85,
      thickness: 0.12,
      y: 1.0,
    }),
    interior: true,
  },
  flags('niche-lintel', r4(PRAYER.x1 - H - 0.35), 1.4, r4(PRAYER.x1 - H), 2.6, 1.97, 0.12, {
    outdoor: false,
    interior: true,
  }),
];

// ── Props ─────────────────────────────────────────────────────────────────────────────────────

/** A portrait on the baithak's back wall (its inner face), facing south; `y` its bottom edge. */
const portrait = (x: number, y: number, scale = 1, id?: string): Props[number] => ({
  ...(id ? { id } : {}),
  asset: 'mdl/portrait-frame-01',
  position: [x, y, r4(BAITHAK.z1 - H)],
  yawDeg: 180,
  scale,
  collider: 'none',
});
/** A place at the kitchen's meal: the patla on its north, the thali south of it, facing the chulha. */
const place = (x: number, id?: string): Props[number] => ({
  ...(id ? { id } : {}),
  asset: 'mdl/thali-place-01',
  position: [x, FL, -1.6],
  yawDeg: 180,
  collider: 'none',
});

/** The diya's flame on the prayer room's altar (the model's flame (0, 0.05, 0.068) turned −90°). */
const DIYA: V3 = [39.5, 1.0, 2.3];
const DIYA_FLAME: V3 = [r4(DIYA[0] - 0.068), r4(DIYA[1] + 0.05), DIYA[2]];
/** Dinesh's lantern on the floor by his chair; its flame 0.11 m up. */
const LANTERN: V3 = [25.95, UP, 14.6];
/** The lectern (the ledger's front, its reader's side, to the west) and the payal on it. */
const LECTERN: V3 = [38.0, FL, 2.0];
/** The lock on the prayer door's latch-side jamb, outside, at chest height. */
const LOCK: V3 = [r4(PRAYER.x0 - H), 1.3, 2.51];
/** Dinesh's transistor on its stool, facing his chair. */
const RADIO: V3 = [25.2, r4(UP + 0.45), 15.4];
/** The stool on the gallery outside Dinesh's door, the portable recorder on its back half. */
const GALLERY_STOOL: V3 = [25.95, UP, 10.55];
const RECORDER: V3 = [25.95, r4(UP + 0.45), 10.64];
/** The kitchen's shelf on its west wall (shelves' tops 0.511, 0.921, 1.331 m). */
const SHELF: V3 = [23.65, FL, -2.0];

const PROPS: Props = [
  // ── The gateway: the watchman's stool by the passage's south wall ──
  { asset: 'mdl/stool-wood-01', position: [11.8, FL, 1.0], yawDeg: 8 },
  // ── The servants' room: charpais along the south wall, a trunk, their transistor ──
  { asset: 'mdl/charpai-01', position: [14.6, FL, -3.3] },
  { id: 'charpai', asset: 'mdl/charpai-01', position: [17.0, FL, -3.3] },
  { asset: 'mdl/charpai-01', position: [19.4, FL, -3.3], yawDeg: 3 },
  { id: 'servants-trunk', asset: 'mdl/tin-trunk-01', position: [21.6, FL, -3.2] },
  { asset: 'mdl/stool-wood-01', position: [21.9, FL, -1.0], yawDeg: -10 },
  {
    id: 'servants-radio',
    asset: 'mdl/radio-transistor-01',
    position: [21.9, r4(FL + 0.45), -1.0],
    yawDeg: 200,
    collider: 'none',
  },
  // ── The baithak: the Rawats on the back wall, the largest over the plaque; the takht under
  // them, the hookah, the men's transistor on a stool ──
  portrait(14.6, 1.6),
  portrait(16.25, 1.6),
  portrait(18.0, 1.5, 1.35, 'portrait'),
  portrait(19.75, 1.6),
  portrait(21.4, 1.6),
  {
    asset: 'mdl/portrait-frame-01',
    position: [r4(BAITHAK.x0 + H), 1.6, 13.4],
    yawDeg: 90,
    collider: 'none',
  },
  { id: 'takht', asset: 'mdl/takht-01', position: [15.4, FL, 15.6], yawDeg: 180 },
  { asset: 'mdl/hookah-01', position: [16.85, FL, 14.9], yawDeg: 160 },
  { asset: 'mdl/stool-wood-01', position: [14.0, FL, 14.6], yawDeg: 5 },
  {
    id: 'baithak-radio',
    asset: 'mdl/radio-transistor-01',
    position: [14.0, r4(FL + 0.45), 14.6],
    yawDeg: 120,
    collider: 'none',
  },
  // ── The room over the outer court: put-away things ──
  { asset: 'mdl/charpai-01', position: [15.2, UP, 16.25] },
  { asset: 'mdl/tin-trunk-01', position: [20.6, UP, 16.4] },
  { asset: 'mdl/tin-trunk-01', position: [21.5, UP, 16.4], yawDeg: 6 },
  { asset: 'mdl/tin-trunk-01', position: [21.05, r4(UP + 0.4), 16.42], yawDeg: -4 },
  // ── Kamini's room: her bed (head to the north wall), the empty cradle beside it, her dressing
  // table and its clouded mirror, a tin trunk at the bed's foot ──
  { id: 'palang', asset: 'mdl/palang-01', position: [27.6, FL, 15.8], yawDeg: 180 },
  { id: 'cradle', asset: 'mdl/cradle-01', position: [25.7, FL, 15.95] },
  { id: 'dressing-table', asset: 'mdl/dressing-table-01', position: [28.9, FL, 12.9], yawDeg: -90 },
  { asset: 'mdl/tin-trunk-01', position: [27.6, FL, 14.35] },
  // ── Dinesh's room: the charpai and its filth, the chair facing the transistor on its stool, the
  // lantern on the floor; what barricaded the door, pulled aside from it ──
  { asset: 'mdl/charpai-01', position: [27.7, UP, 16.3] },
  { asset: 'mdl/debris-01', position: [26.6, UP, 15.0], yawDeg: 15, collider: 'none' },
  { id: 'chair', asset: 'mdl/chair-wood-01', position: [25.2, UP, 14.2], yawDeg: 0 },
  { asset: 'mdl/stool-wood-01', position: [RADIO[0], UP, RADIO[2]] },
  { id: 'radio', asset: 'mdl/radio-transistor-01', position: RADIO, yawDeg: 180, collider: 'none' },
  { id: 'lantern', asset: 'mdl/lantern-hurricane-01', position: LANTERN, collider: 'none' },
  { asset: 'mdl/almirah-steel-01', position: [23.95, UP, 11.85], yawDeg: 90 },
  { asset: 'mdl/bench-wood-01', position: [27.0, UP, 11.4] },
  { asset: 'mdl/tin-trunk-01', position: [26.9, r4(UP + 0.45), 11.42], yawDeg: 4 },
  // ── The gallery outside his door: the stool and his portable recorder ──
  { asset: 'mdl/stool-wood-01', position: GALLERY_STOOL, yawDeg: 3 },
  {
    id: 'dinesh-recorder',
    asset: 'mdl/two-in-one-01',
    position: RECORDER,
    yawDeg: 180,
    scale: 0.6,
    collider: 'none',
  },
  // ── The zenana room: the almirah (to hide in), a charpai, a trunk ──
  { id: 'almirah', asset: 'mdl/almirah-steel-01', position: [30.05, FL, 14.5], yawDeg: 90 },
  { asset: 'mdl/charpai-01', position: [32.9, FL, 16.25] },
  { asset: 'mdl/tin-trunk-01', position: [34.85, FL, 13.2], yawDeg: 90 },
  // ── The far room upstairs ──
  { asset: 'mdl/charpai-01', position: [32.9, UP, 16.25], yawDeg: -4 },
  { asset: 'mdl/tin-trunk-01', position: [30.4, UP, 16.4] },
  { asset: 'mdl/stool-wood-01', position: [34.6, UP, 12.4], yawDeg: 30 },
  // ── The inner court: the women's bench ──
  { asset: 'mdl/bench-wood-01', position: [31.5, FL, 8.4] },
  // ── The kitchen: the chulha, the cook's stool, the meal laid (five places, one more than sat),
  // the shelf of brass and the cassette player ──
  { id: 'chulha', asset: 'mdl/chulha-01', position: [25.0, FL, -4.3] },
  { asset: 'mdl/stool-wood-01', position: [25.0, FL, -3.25], yawDeg: -6 },
  place(25.9),
  place(26.55),
  place(27.2),
  place(27.85),
  place(28.5, 'extra-thali'),
  { id: 'shelf', asset: 'mdl/shelf-wood-01', position: SHELF, yawDeg: 90 },
  {
    asset: 'mdl/thalis-01',
    position: [SHELF[0], r4(FL + 0.921), -1.95],
    yawDeg: 90,
    collider: 'none',
  },
  {
    id: 'kitchen-recorder',
    asset: 'mdl/two-in-one-01',
    position: [SHELF[0], r4(FL + 1.331), -1.75],
    yawDeg: 90,
    collider: 'none',
  },
  // ── The kitchen yard: the woodpile (to hide behind) ──
  {
    id: 'woodpile',
    asset: 'mdl/woodpile-01',
    position: [31.2, 0, -2.4],
    box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
  },
  // ── The prayer room: the lectern with the ledger, the reel-to-reel on its low table, the safe,
  // the cold brass lamps and the one diya burning on the altar; outside, the lock on the jamb ──
  { id: 'ledger', asset: 'mdl/ledger-01', position: LECTERN, yawDeg: -90 },
  { id: 'reel-recorder', asset: 'mdl/reel-recorder-01', position: [37.9, FL, 0.42] },
  { id: 'safe', asset: 'mdl/safe-01', position: [39.3, FL, 3.35], yawDeg: -90 },
  { asset: 'mdl/brass-lamps-01', position: [39.55, 1.0, 1.85], yawDeg: -90, collider: 'none' },
  { id: 'diya', asset: 'mdl/diya-01', position: DIYA, yawDeg: -90, collider: 'none' },
  {
    id: 'combination-lock',
    asset: 'mdl/combination-lock-01',
    position: LOCK,
    yawDeg: -90,
    collider: 'none',
  },
];

// ── The prefab ────────────────────────────────────────────────────────────────────────────────

const input: PoiPrefabInput = {
  id: 'prefab:haveli',
  poi: 'poi:haveli',
  buildings: [
    // The gateway: the gate from the drive, the passage, an arch into the outer court; above, a
    // shut room with a jharokha over the drive and one over the court.
    building(
      'gateway',
      GATEWAY,
      0,
      [
        {
          height: G,
          enterable: true,
          reverb: 'room',
          plinth: false,
          outside: 'stone',
          holes: {
            west: [door(2.5, 'gate', 1.6, 'left', 'closed', 2.6)],
            east: [gap(2.5, 1.8, 2.8)],
          },
        },
        {
          height: 2.8,
          plinth: false,
          holes: {
            west: [shut(2.5, { sill: 0.25, height: 1.9 })],
            east: [shut(2.5, { sill: 0.25, height: 1.9 })],
            north: [shut(10.5, { width: 0.7, sill: 1.0, height: 0.9 })],
            south: [shut(10.5, { width: 0.7, sill: 1.0, height: 0.9 })],
          },
        },
      ],
      {
        roof: { style: 'slate', pitchDeg: 28, overhangM: 0.4 },
        paint: { ...OCHRE, inside: '#bdb39c' },
        balconies: [
          { storey: 1, side: 'west', at: 2.5, width: 2.0, depth: 0.7 },
          { storey: 1, side: 'east', at: 2.5, width: 2.0, depth: 0.7 },
        ],
      },
    ),
    // The servants' room along the outer court's south side.
    building(
      'servants',
      SERVANTS,
      0,
      [
        {
          height: G,
          enterable: true,
          plinth: false,
          outside: 'stone',
          holes: {
            north: [win(14.5), door(16.0, 'servants', 0.95, 'right'), win(20.0)],
            south: [
              shut(15.0, { width: 0.7, sill: 1.6, height: 0.7 }),
              shut(20.0, { width: 0.7, sill: 1.6, height: 0.7 }),
            ],
            west: [shut(-2.0, { width: 0.8, sill: 1.2, height: 1.0 })],
          },
        },
      ],
      {
        roof: { style: 'slate', pitchDeg: 22, overhangM: 0.4 },
        paint: { ...OCHRE, inside: '#c4b89f' },
      },
    ),
    // The north range, turned to face the courts: the baithak (and the room over it).
    building(
      'baithak',
      BAITHAK,
      180,
      [
        {
          height: G,
          enterable: true,
          reverb: 'hall',
          plinth: false,
          outside: 'stone',
          holes: {
            south: [
              win(15.0, { sill: 0.8, height: 1.6 }),
              door(18.0, 'baithak', 1.2, 'left', 'closed', 2.4),
              win(21.0, { sill: 0.8, height: 1.6 }),
            ],
            west: [shut(14.0, { sill: 0.9, height: 1.4 })],
          },
        },
        {
          height: U,
          enterable: true,
          floor: 'wood',
          holes: {
            south: [
              shut(15.0, { sill: 0.8, height: 1.3 }),
              win(18.0, { sill: 0.8, height: 1.3 }),
              door(21.5, 'upper-room', 0.9, 'right'),
            ],
            north: [shut(16.0, { sill: 0.9, height: 1.2 }), shut(20.0, { sill: 0.9, height: 1.2 })],
            west: [shut(14.0, { sill: 0.9, height: 1.2 })],
          },
        },
      ],
      { roof: { style: 'rcc', parapet: 0 }, paint: OCHRE },
    ),
    // Kamini's room, and over it Dinesh's (his door locked; his windows shut and papered).
    building(
      'kamini',
      KAMINI,
      180,
      [
        {
          height: G,
          enterable: true,
          plinth: false,
          outside: 'stone',
          holes: {
            south: [door(25.0, 'kamini', 0.95, 'left'), win(27.8, { sill: 0.8, height: 1.5 })],
            north: [shut(26.3, { sill: 1.2, height: 1.2 })],
          },
        },
        {
          height: U,
          enterable: true,
          floor: 'wood',
          holes: {
            south: [
              door(25.0, 'dinesh', 0.9, 'left', 'locked'),
              shut(27.8, { sill: 0.8, height: 1.3 }),
            ],
            north: [shut(26.3, { sill: 0.8, height: 1.3 })],
          },
        },
      ],
      { roof: { style: 'rcc', parapet: 0 }, paint: { ...OCHRE, inside: '#c9bb9c' } },
    ),
    // The zenana room, and over it the far room at the gallery's end.
    building(
      'zenana',
      ZENANA,
      180,
      [
        {
          height: G,
          enterable: true,
          plinth: false,
          outside: 'stone',
          holes: {
            south: [door(31.2, 'zenana', 0.95, 'right'), win(34.0, { sill: 0.8, height: 1.5 })],
            north: [shut(32.6, { sill: 1.2, height: 1.2 })],
            east: [shut(14.0, { width: 0.9, sill: 1.0, height: 1.3 })],
          },
        },
        {
          height: U,
          enterable: true,
          floor: 'wood',
          holes: {
            south: [door(31.2, 'upper-far', 0.9, 'right'), shut(34.0, { sill: 0.8, height: 1.3 })],
            north: [shut(32.6, { sill: 0.9, height: 1.2 })],
            east: [shut(14.0, { width: 0.9, sill: 0.9, height: 1.2 })],
          },
        },
      ],
      { roof: { style: 'rcc', parapet: 0 }, paint: OCHRE },
    ),
    // The kitchen on the inner court's south side, a back doorway to its yard, a smoke hole.
    building(
      'kitchen',
      KITCHEN,
      0,
      [
        {
          height: G,
          enterable: true,
          plinth: false,
          outside: 'stone',
          holes: {
            north: [door(25.2, 'kitchen', 0.95, 'left'), win(27.8, { sill: 0.9, height: 1.2 })],
            east: [gap(-2.5, 0.9, 2.1)],
            south: [
              win(25.0, { width: 0.7, sill: 1.9, height: 0.7, shutters: 'none', frame: false }),
            ],
          },
        },
      ],
      {
        roof: { style: 'slate', pitchDeg: 22, overhangM: 0.4 },
        paint: { ...OCHRE, inside: '#7f7466' },
      },
    ),
    // The prayer room: windowless coursed stone inside and out, its door locked.
    building(
      'prayer',
      PRAYER,
      0,
      [
        {
          height: PRAYER_H,
          enterable: true,
          reverb: 'stepwell',
          plinth: false,
          outside: 'stone',
          inside: 'stone',
          holes: { west: [door(2.0, 'prayer', 0.9, 'right', 'locked', 2.0)] },
        },
      ],
      { roof: { style: 'slate', pitchDeg: 30, overhangM: 0.3 }, paint: OCHRE },
    ),
  ],
  pieces: PIECES,
  props: PROPS.map((p) => ({ ...p, interior: isInside(p.position) })),
  lights: [
    // The prayer room's diya, burning low; Dinesh's lantern, turned down: the only lights.
    {
      id: 'prayer-lamp',
      kind: 'oil-lamp',
      position: DIYA_FLAME,
      color: '#ffb36b',
      intensity: 3.5,
      rangeM: 3.6,
      flicker: 0.3,
    },
    {
      id: 'dinesh-lamp',
      kind: 'lantern',
      position: [LANTERN[0], r4(LANTERN[1] + 0.11), LANTERN[2]],
      intensity: 5,
      rangeM: 4,
      flicker: 0.55,
    },
    // Every other fitting, dead since 1986 (registered so a script may bring one back).
    { id: 'gateway-lamp', kind: 'bulb', position: [10.5, 3.15, 2.5], on: false },
    { id: 'servants-lamp', kind: 'bulb', position: [18.0, 3.15, -2.0], on: false },
    { id: 'baithak-lamp', kind: 'bulb', position: [18.0, 3.15, 14.0], on: false },
    { id: 'upper-room-lamp', kind: 'bulb', position: [18.0, 6.1, 14.0], on: false },
    { id: 'kamini-lamp', kind: 'bulb', position: [26.3, 3.15, 14.0], on: false },
    { id: 'dinesh-bulb', kind: 'bulb', position: [26.3, 6.1, 14.0], on: false },
    { id: 'zenana-lamp', kind: 'bulb', position: [32.6, 3.15, 14.0], on: false },
    { id: 'upper-far-lamp', kind: 'bulb', position: [32.6, 6.1, 14.0], on: false },
    { id: 'kitchen-lamp', kind: 'bulb', position: [26.3, 3.15, -2.5], on: false },
    {
      id: 'gallery-lamp',
      kind: 'bulb',
      position: [25.0, 5.5, 10.4],
      on: false,
      interior: false,
    },
  ],
  markers: {
    // Before the gate on the drive, facing it.
    gate: { position: [6.6, 0, 2.5], yawDeg: -90 },
    courtyard: { position: [18.5, FL, 5.0], yawDeg: -90 },
    // Inside the baithak's door, facing the portraits; before the plaque (1.5 m), facing it.
    'portrait-hall': { position: [18.0, FL, 11.9], yawDeg: 180 },
    plaque: { position: [18.0, FL, 15.35], yawDeg: 180 },
    zenana: { position: [29.5, FL, 5.5], yawDeg: 180 },
    'kamini-room': { position: [25.0, FL, 11.9], yawDeg: 180 },
    'prayer-door': { position: [35.0, FL, 2.0], yawDeg: -90 },
    'prayer-room': { position: [36.7, FL, 2.9], yawDeg: -90 },
    // At the lectern, its reader's side, facing the ledger.
    ledger: { position: [37.4, FL, 2.0], yawDeg: -90 },
    kitchen: { position: [25.2, FL, -0.9], yawDeg: 0 },
    // On the gallery outside his door, facing it; inside, facing the room.
    'dinesh-door': { position: [25.0, UP, 10.1], yawDeg: 180 },
    'dinesh-room': { position: [25.0, UP, 12.0], yawDeg: 180 },
    // His voice: from the shut room over the outer court on arrival, by his chair, and from the far
    // room at the gallery's end.
    'dinesh-voice-1': { position: [18.0, UP, 14.0], yawDeg: 0 },
    'dinesh-voice-2': { position: [25.75, UP, 14.1], yawDeg: 0 },
    'dinesh-voice-3': { position: [32.6, UP, 13.8], yawDeg: 0 },
    // At the top of the stair down the bank, facing down it.
    terrace: { position: [35.9, TERRACE.top, -8.6], yawDeg: 0 },
    // Resting spots: the takht, Kamini's dressing table, the safe, the kitchen shelf, the stool
    // outside Dinesh's door, the servants' trunk.
    'collectible-1': { position: [15.1, 0.48, 15.4], yawDeg: 0 },
    'collectible-2': { position: [28.75, 0.77, 12.72], yawDeg: 0 },
    'collectible-3': { position: [39.15, r4(FL + 0.712), 3.35], yawDeg: 0 },
    'collectible-4': { position: [SHELF[0], r4(FL + 0.511), -2.35], yawDeg: 0 },
    'collectible-5': { position: [GALLERY_STOOL[0], r4(UP + 0.45), 10.47], yawDeg: 0 },
    'collectible-6': { position: [21.6, r4(FL + 0.4), -3.2], yawDeg: 0 },
  },
  // The payal on the lectern's bare third, beside the ledger (the lectern turned −90°: its local
  // x is north).
  items: [
    { id: 'payal', item: 'item:payal', position: [LECTERN[0], r4(FL + 0.926), 2.26], yawDeg: 20 },
    // P17.1 (orchestrator): Night 3's papers at the resting spots (`content/documents/night3.ts`):
    // the 1952 deed on the takht, Kamini's diary on her dressing table, the Thakur's letter on the
    // safe, Dinesh's note on the stool by his tape.
    { id: 'station-deed', document: 'doc:station-deed', position: [15.1, 0.48, 15.4], yawDeg: 12 },
    {
      id: 'kamini-diary',
      document: 'doc:kamini-diary',
      position: [28.75, 0.77, 12.72],
      yawDeg: -8,
    },
    {
      id: 'bhairav-letter',
      document: 'doc:bhairav-letter',
      position: [39.15, r4(FL + 0.712), 3.35],
      yawDeg: 25,
    },
    {
      id: 'dinesh-note',
      document: 'doc:dinesh-note',
      position: [r4(GALLERY_STOOL[0] - 0.12), r4(UP + 0.45), 10.47],
      yawDeg: 90,
    },
  ],
  hideSpots: [
    { id: 'almirah', kind: 'almirah', position: [30.05, FL, 14.5], yawDeg: 90 },
    { id: 'under-charpai', kind: 'under-charpai', position: [17.0, FL, -3.3] },
    // Crouched behind it on the kitchen's side.
    { id: 'woodpile', kind: 'woodpile', position: [31.2, 0, -2.4], yawDeg: -90 },
  ],
  interactables: [
    {
      id: 'combination-lock',
      kind: 'combination-lock',
      position: [r4(LOCK[0] - 0.05), LOCK[1], LOCK[2]],
      yawDeg: -90,
    },
    { id: 'reel-player', kind: 'reel-player', position: [37.9, r4(FL + 0.6), 0.44] },
    // P17.1 (orchestrator): the ledger's open pages, read where it lies (`doc:pact-ledger`).
    { id: 'ledger', kind: 'ledger', position: [LECTERN[0], r4(FL + 0.98), 1.85], yawDeg: -90 },
    {
      id: 'kitchen-tape',
      kind: 'tape-player',
      position: [r4(SHELF[0] + 0.05), r4(FL + 1.43), -1.75],
      yawDeg: 90,
    },
    {
      id: 'dinesh-tape',
      kind: 'tape-player',
      position: [RECORDER[0], r4(RECORDER[1] + 0.07), 10.6],
      yawDeg: 180,
    },
    {
      id: 'radio',
      kind: 'radio',
      position: [RADIO[0], r4(RADIO[1] + 0.09), RADIO[2]],
      yawDeg: 180,
    },
  ],
  decals: [
    // Over the gate, outside: the house's name.
    {
      id: 'gate-board',
      kind: 'board',
      position: [r4(GATEWAY.x0 - H), 3.02, 2.5],
      yawDeg: -90,
      sizeM: [1.7, 0.42],
      paint: '#3a2a1c',
      lines: [
        { text: 'रावत हवेली', size: 0.56 },
        { text: 'सन् १८८०', size: 0.28 },
      ],
    },
    // The plaque under the largest portrait (legible by torchlight from 1.5 m).
    {
      id: 'plaque',
      kind: 'board',
      position: [18.0, 1.22, r4(BAITHAK.z1 - H)],
      yawDeg: 180,
      sizeM: [1.2, 0.42],
      paint: '#1f1a10',
      lines: [
        { text: 'ठाकुर हरि सिंह रावत', size: 0.48 },
        { text: 'अकाल · सन् १९०२', size: 0.34 },
      ],
      interior: true,
    },
    // Newspapers pasted over Dinesh's windows from inside.
    {
      id: 'newspaper-1',
      kind: 'board',
      position: [27.52, 4.86, r4(KAMINI.z0 + H)],
      sizeM: [0.6, 1.42],
      paint: '#c9c1aa',
      lines: [
        { text: 'पर्वत समाचार', size: 0.14 },
        { text: 'कालाघाट खाली', size: 0.12 },
        { text: 'भूस्खलन से सड़कें बंद', size: 0.08 },
        { text: '२४ अगस्त १९८६', size: 0.06 },
      ],
      interior: true,
    },
    {
      id: 'newspaper-2',
      kind: 'board',
      position: [28.1, 4.84, r4(KAMINI.z0 + H)],
      sizeM: [0.56, 1.4],
      paint: '#bfb69c',
      lines: [
        { text: 'जन वाणी', size: 0.12 },
        { text: 'रिले केंद्र बंद', size: 0.11 },
        { text: 'आकाशवाणी पर चुप्पी', size: 0.08 },
        { text: '१९८७', size: 0.07 },
      ],
      interior: true,
    },
    {
      id: 'newspaper-3',
      kind: 'board',
      position: [26.3, 4.86, r4(KAMINI.z1 - H)],
      yawDeg: 180,
      sizeM: [1.16, 1.42],
      paint: '#c6bea6',
      lines: [
        { text: 'पर्वत समाचार', size: 0.13 },
        { text: 'छह लोग जो बच गए', size: 0.11 },
        { text: 'कालाघाट की रात का रहस्य', size: 0.07 },
        { text: '१९९१', size: 0.06 },
      ],
      interior: true,
    },
    // The kitchen's calendar, stopped at August 1986.
    {
      id: 'calendar-kitchen',
      kind: 'calendar',
      position: [26.5, 1.75, r4(KITCHEN.z1 - H)],
      yawDeg: 180,
      sizeM: [0.4, 0.6],
      paint: '#2d5f7a',
      art: 'sun',
      month: '1986-08',
      lines: [{ text: 'पंत किराना भंडार · कालाघाट', size: 0.9 }],
      interior: true,
    },
  ],
};

export const HAVELI_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
