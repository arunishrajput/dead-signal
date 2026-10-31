import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The Bhairav Mandir in its sacred deodar grove (P10.6; GDD §6.1 "safe-ish places", §6.2, §7.6,
 * §13, §14): the player's sanctuary. A small Kumaoni stone shrine at the end of the mandir lane,
 * facing east down it: a raised flagstone platform (jagati) with steps, the square stone cella
 * under a stepped pyramidal (phamsana) slate roof crowned by a stone amalaka and a brass kalash,
 * its carved wooden doorway garlanded with marigolds, a diya either side; inside, by the
 * light of a diya, the sindoor-smeared stone (aniconic: no image or likeness of any deity) with
 * the puja vessels before it. Before the door, brass bells on a wooden beam across the way in (the
 * first ringable bells: P11 rings them, P14 gives them their stun); a red tin donation box; a
 * peepal on its own stone platform with kalava threads round its trunk and a diya at its foot; a
 * low stone wall round the compound with lamps on its gateposts. Calm, cared for, old: nothing
 * here is broken, burnt or defaced, and the horror never comes in.
 *
 * **Frame:** the POI isn't turned, so local = world − (−160, −260): +x east, +z north, the pad's
 * height 0 (the clearing is flat; the grove's deodars stand from 33 m out). The mandir lane comes
 * in from the east along z ≈ 0 and ends at the centre, where `?spawn=mandir` stands: the gate is 3
 * m west of it, the shrine's door 13 m, on the lane's axis. The shrine is a room: reverb
 * `stepwell` (bright stone, the flutter's 21 ms is this cella's 3.6 m wall to wall; bells ring
 * long in it). Its stone walls are the kit's `slate` faces (coursed grey stone), as are the
 * platforms' faces and treads.
 */

type V3 = [number, number, number];

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** Where a diya's flame burns: its model's flame (0, 0.05, 0.068) turned by the prop's yaw. */
function flame(at: V3, yawDeg: number): V3 {
  const a = (yawDeg * Math.PI) / 180;
  return [r4(at[0] + 0.068 * Math.sin(a)), r4(at[1] + 0.05), r4(at[2] + 0.068 * Math.cos(a))];
}

/** A kit wall of coursed stone (slate faces both sides, no plinth). */
function stoneWall(
  id: string,
  position: V3,
  yawDeg: number,
  width: number,
  height: number,
  thickness: number,
  extend: { start?: number; end?: number } = {},
) {
  return {
    id,
    spec: {
      kind: 'wall' as const,
      width,
      height,
      thickness,
      plinth: false,
      outside: 'slate' as const,
      inside: 'slate' as const,
      ...(extend.start === undefined ? {} : { extendStart: extend.start }),
      ...(extend.end === undefined ? {} : { extendEnd: extend.end }),
    },
    position,
    yawDeg,
  };
}

/**
 * A flagstone podium: a slab (slate top) from (x0, z0) over w × d with its top at `top`, faced
 * with coursed stone on all four sides (`face` thick, standing just outside the slab), the east
 * face left open over `gap` (z0 + gap[0] … z0 + gap[1]) for steps.
 */
function podium(
  id: string,
  x0: number,
  z0: number,
  w: number,
  d: number,
  top: number,
  gap: readonly [number, number] | null = null,
) {
  const face = 0.12;
  const h = top + 0.1;
  const y = -0.1;
  const x1 = x0 + w;
  const z1 = z0 + d;
  const pieces = [
    {
      id: `${id}-slab`,
      spec: {
        kind: 'slab' as const,
        width: w,
        depth: d,
        thickness: h,
        top: 'slate' as const,
        bottom: 'concrete' as const,
        outdoor: true,
      },
      position: [x0, top, z0] as V3,
    },
    // South and north run past the corners; west and east fit between them.
    stoneWall(`${id}-south`, [x0, y, r4(z0 - face / 2)], 0, w, h, face, {
      start: face,
      end: face,
    }),
    stoneWall(`${id}-north`, [x1, y, r4(z1 + face / 2)], 180, w, h, face, {
      start: face,
      end: face,
    }),
    stoneWall(`${id}-west`, [r4(x0 - face / 2), y, z1], 90, d, h, face),
  ];
  const east = r4(x1 + face / 2);
  if (gap === null) {
    pieces.push(stoneWall(`${id}-east`, [east, y, z0], -90, d, h, face));
  } else {
    pieces.push(stoneWall(`${id}-east-s`, [east, y, z0], -90, gap[0], h, face));
    pieces.push(stoneWall(`${id}-east-n`, [east, y, z0 + gap[1]], -90, d - gap[1], h, face));
  }
  return pieces;
}

// ── The plan (POI-local metres) ──────────────────────────────────────────────────────────────
/** The platform (jagati): x −19 … −8, z −5 … 5, its flags 0.6 m up; steps down its east side. */
const PLATFORM = { x0: -19, z0: -5, w: 11, d: 10, top: 0.6 } as const;
/** The shrine's cella: a 4 × 4 m footprint (walls 0.4 m) on the platform, its door to the east. */
const SHRINE = { x0: -17, z0: -2, size: 4, wall: 0.4, storey: 2.8 } as const;
const SHRINE_X = SHRINE.x0 + SHRINE.size / 2;
/** The front wall's outside face (x), the floor's top. */
const FRONT_X = SHRINE.x0 + SHRINE.size + SHRINE.wall / 2;
const FLOOR_Y = PLATFORM.top + 0.02;
/** The bell beam: posts at x −10.4, z ±1.6; the beam's underside 2.4 m above the platform. */
const BEAM = { x: -10.4, z: 1.75, y: PLATFORM.top + 2.4 } as const;
/** The peepal's stone platform (chabutra): 3 × 3 m round the trunk, 0.45 m up. */
const PEEPAL = { x: -5.5, z: 8, size: 3, top: 0.45 } as const;
/** The compound wall's centrelines: x −24 … −3, z −11 … 11; the gate 3.2 m wide on z = 0. */
const COMPOUND = { x0: -24, x1: -3, z0: -11, z1: 11, height: 0.75, wall: 0.4, gate: 1.6 } as const;

/**
 * The phamsana roof: slate-topped slabs stepping in over the RCC roof, each over a recessed neck
 * (half-widths round the shrine's centre; the RCC slab spans ±2.26).
 */
const TIERS = [2.55, 2.22, 1.89, 1.56, 1.23, 0.9, 0.57] as const;
const ROOF_Y = PLATFORM.top + SHRINE.storey + 0.15;

function roofTiers(): { pieces: NonNullable<PoiPrefabInput['pieces']>; top: number } {
  const pieces: NonNullable<PoiPrefabInput['pieces']> = [];
  let y = ROOF_Y;
  TIERS.forEach((half, i) => {
    const th = i === 0 ? 0.22 : 0.2;
    y = r4(y + th);
    pieces.push({
      id: `tier-${i + 1}`,
      spec: {
        kind: 'slab' as const,
        width: 2 * half,
        depth: 2 * half,
        thickness: th,
        top: 'slate' as const,
        bottom: 'concrete' as const,
        outdoor: true,
      },
      position: [r4(SHRINE_X - half), y, -half] as V3,
    });
    const next = TIERS[i + 1];
    if (next === undefined) return;
    // The neck under the next tier, 0.12 m in from its edge: a shadow line.
    const neck = next - 0.12;
    y = r4(y + 0.16);
    pieces.push({
      id: `neck-${i + 1}`,
      spec: {
        kind: 'slab' as const,
        width: r4(2 * neck),
        depth: r4(2 * neck),
        thickness: 0.16,
        top: 'concrete' as const,
        bottom: 'concrete' as const,
        outdoor: true,
      },
      position: [r4(SHRINE_X - neck), y, r4(-neck)] as V3,
    });
  });
  return { pieces, top: y };
}
const ROOF = roofTiers();

/** Plank fascia under the first tier's edge on all four sides: 0.22 m deep, 4 cm thick. */
function fascia(): NonNullable<PoiPrefabInput['pieces']> {
  const half = TIERS[0];
  const t = 0.04;
  const y = ROOF_Y - 0.22;
  const board = (id: string, position: V3, yawDeg: number, width: number) => ({
    id,
    spec: {
      kind: 'wall' as const,
      width,
      height: 0.22,
      thickness: t,
      plinth: false,
      outside: 'wood' as const,
      inside: 'wood' as const,
    },
    position,
    yawDeg,
  });
  const inner = r4(half - t / 2);
  return [
    board('fascia-s', [r4(SHRINE_X - half), y, -inner], 0, 2 * half),
    board('fascia-n', [r4(SHRINE_X + half), y, inner], 180, 2 * half),
    board('fascia-w', [r4(SHRINE_X - inner), y, r4(half - t)], 90, r4(2 * (half - t))),
    board('fascia-e', [r4(SHRINE_X + inner), y, r4(-(half - t))], -90, r4(2 * (half - t))),
  ];
}

/** The bells across the way in, south to north: z, and the model's scale. */
const BELLS = [
  { z: -1.05, scale: 0.85 },
  { z: -0.35, scale: 1.2 },
  { z: 0.35, scale: 1 },
  { z: 1.05, scale: 0.75 },
] as const;

/** The cella's own bell, hung from the ceiling before the stone. */
const INNER_BELL = { x: -14.6, scale: 0.9 } as const;

/** Diyas: inside before the stone, either side of the door, on the gateposts, along the platform's
 * edge and under the peepal. */
const DIYA_SHRINE: V3 = [-15.96, r4(FLOOR_Y + 0.14), -0.26];
const DIYA_DOOR_S: V3 = [r4(FRONT_X + 0.22), PLATFORM.top, -1.05];
const DIYA_DOOR: readonly V3[] = [[r4(FRONT_X + 0.22), PLATFORM.top, 1.05], DIYA_DOOR_S];
const DIYA_PEEPAL: V3 = [-6.65, PEEPAL.top, 6.85];
const PEEPAL_DIYA_YAW = -135;
const DIYA_EDGE: readonly V3[] = [
  [-8.2, PLATFORM.top, -2.1],
  [-8.2, PLATFORM.top, -3.2],
  [-8.2, PLATFORM.top, 2.1],
  [-8.2, PLATFORM.top, 3.2],
];
const DIYA_GATE: readonly V3[] = [
  [COMPOUND.x1, 1.15, -1.85],
  [COMPOUND.x1, 1.15, 1.85],
];

const diya = (at: V3, yawDeg = 90) => ({
  asset: 'mdl/diya-01',
  position: at,
  yawDeg,
  collider: 'none' as const,
});

const input: PoiPrefabInput = {
  id: 'prefab:mandir',
  poi: 'poi:mandir',
  buildings: [
    {
      // The cella: coursed stone, a doorway to the east, a small open window in each side wall;
      // the floor and ceiling stone and smoke.
      id: 'shrine',
      // Front (+z) to the east: the footprint covers x −17 … −13, z −2 … 2.
      position: [SHRINE.x0, PLATFORM.top, SHRINE.z0 + SHRINE.size],
      yawDeg: 90,
      footprint: [SHRINE.size, SHRINE.size],
      storeys: [
        {
          height: SHRINE.storey,
          thickness: SHRINE.wall,
          enterable: true,
          reverb: 'stepwell',
          plinth: false,
          outside: 'slate',
          inside: 'slate',
          openings: {
            // The door on z = 0 (from outside, x runs from the north corner). No lamp niches
            // beside it: two lit squares at eye height either side of a dark door read, from the
            // lane, as a pair of glowing eyes (GDD §14); the door's lamps stand on the platform.
            front: [
              {
                kind: 'door',
                x: 1.5,
                width: 1,
                height: 2,
                frame: false,
                door: { state: 'none' },
              },
            ],
            right: [{ kind: 'window', x: 1.75, width: 0.5, sill: 1.3, height: 0.5, glass: false }],
            left: [{ kind: 'window', x: 1.75, width: 0.5, sill: 1.3, height: 0.5, glass: false }],
          },
        },
      ],
      // A flat RCC slab under the stepped slate tiers (`TIERS`): no parapet.
      roof: { style: 'rcc', parapet: 0 },
      // The slab's underside: a ceiling blackened by a century of lamp smoke.
      paint: { color: '#d8cfba', peel: 0, inside: '#4a3f36' },
    },
  ],
  pieces: [
    ...podium(
      'platform',
      PLATFORM.x0,
      PLATFORM.z0,
      PLATFORM.w,
      PLATFORM.d,
      PLATFORM.top,
      [3.5, 6.5],
    ),
    // Four stone steps up the platform's east side, on the lane's axis.
    {
      id: 'steps',
      spec: {
        kind: 'stairs',
        width: 3,
        rise: 0.6,
        run: 1.2,
        steps: 4,
        slot: 'slate',
        outdoor: true,
      },
      position: [PLATFORM.x0 + PLATFORM.w + 1.2, 0, -1.5],
      yawDeg: -90,
    },
    // The cella's floor: stone flags over the kit's floor slab (dry: not `outdoor`; in the shell's
    // slate batch rather than an interior one of its own).
    {
      id: 'shrine-floor',
      spec: { kind: 'slab', width: 3.6, depth: 3.6, thickness: 0.01, top: 'slate' },
      position: [SHRINE.x0 + SHRINE.wall / 2, r4(FLOOR_Y + 0.01), -1.8],
    },
    ...ROOF.pieces,
    // The bell beam on two square wooden posts (kit walls of wood: a pillar's brick footing and
    // concrete cap would add two more batches to draw).
    ...[-1.6, 1.6].map((z, i) => ({
      id: `bell-post-${i === 0 ? 's' : 'n'}`,
      spec: {
        kind: 'wall' as const,
        width: 0.16,
        height: 2.4,
        thickness: 0.16,
        plinth: false,
        outside: 'wood' as const,
        inside: 'wood' as const,
      },
      position: [BEAM.x, PLATFORM.top, z - 0.08] as V3,
      yawDeg: -90,
    })),
    {
      id: 'bell-beam',
      spec: {
        kind: 'wall',
        width: 2 * BEAM.z,
        height: 0.18,
        thickness: 0.18,
        plinth: false,
        outside: 'wood',
        inside: 'wood',
      },
      position: [BEAM.x, BEAM.y, -BEAM.z],
      yawDeg: -90,
    },
    // A little slate gable over the beam: a bell gate, not a bare frame.
    {
      id: 'bell-cap',
      spec: {
        kind: 'roof',
        style: 'slate',
        shape: 'gable',
        width: 2 * BEAM.z + 0.2,
        depth: 0.5,
        overhang: 0.12,
        infill: 'none',
        wall: 0.18,
      },
      position: [BEAM.x + 0.25, BEAM.y + 0.18, -BEAM.z - 0.1],
      yawDeg: -90,
    },
    // Wooden fascia boards round the roof's first tier (Kumaoni eaves), hiding the RCC slab.
    ...fascia(),
    // The peepal's chabutra.
    ...podium(
      'chabutra',
      PEEPAL.x - PEEPAL.size / 2,
      PEEPAL.z - PEEPAL.size / 2,
      PEEPAL.size,
      PEEPAL.size,
      PEEPAL.top,
    ),
    // The compound wall: low coursed stone, the gate on the lane with two taller posts.
    stoneWall(
      'wall-south',
      [COMPOUND.x0, 0, COMPOUND.z0],
      0,
      COMPOUND.x1 - COMPOUND.x0,
      COMPOUND.height,
      COMPOUND.wall,
      { start: COMPOUND.wall / 2, end: COMPOUND.wall / 2 },
    ),
    stoneWall(
      'wall-north',
      [COMPOUND.x1, 0, COMPOUND.z1],
      180,
      COMPOUND.x1 - COMPOUND.x0,
      COMPOUND.height,
      COMPOUND.wall,
      { start: COMPOUND.wall / 2, end: COMPOUND.wall / 2 },
    ),
    stoneWall(
      'wall-west',
      [COMPOUND.x0, 0, COMPOUND.z1],
      90,
      COMPOUND.z1 - COMPOUND.z0,
      COMPOUND.height,
      COMPOUND.wall,
      { start: -COMPOUND.wall / 2, end: -COMPOUND.wall / 2 },
    ),
    stoneWall(
      'wall-east-s',
      [COMPOUND.x1, 0, COMPOUND.z0],
      -90,
      COMPOUND.z1 - (COMPOUND.gate + 0.5),
      COMPOUND.height,
      COMPOUND.wall,
      { start: -COMPOUND.wall / 2 },
    ),
    stoneWall(
      'wall-east-n',
      [COMPOUND.x1, 0, COMPOUND.gate + 0.5],
      -90,
      COMPOUND.z1 - (COMPOUND.gate + 0.5),
      COMPOUND.height,
      COMPOUND.wall,
      { end: -COMPOUND.wall / 2 },
    ),
    stoneWall('gatepost-s', [COMPOUND.x1, 0, -(COMPOUND.gate + 0.5)], -90, 0.5, 1.15, 0.5),
    stoneWall('gatepost-n', [COMPOUND.x1, 0, COMPOUND.gate], -90, 0.5, 1.15, 0.5),
  ],
  props: [
    // The shrine: the doorway, its garland, the crown on the roof.
    {
      id: 'doorway',
      asset: 'mdl/temple-doorway-01',
      position: [FRONT_X, PLATFORM.top, 0],
      yawDeg: 90,
      // Only the threshold stands in the way (the jambs are against the wall).
      box: { center: [0, 0.035, 0.15], half: [0.72, 0.035, 0.15] },
    },
    {
      asset: 'mdl/garland-01',
      position: [r4(FRONT_X + 0.155), PLATFORM.top + 2.2, 0],
      yawDeg: 90,
      collider: 'none',
    },
    {
      id: 'finial',
      asset: 'mdl/temple-finial-01',
      position: [SHRINE_X, ROOF.top, 0],
      collider: 'none',
    },
    // Inside: the stone, a diya on its step, a garland on the wall over it, the cella's own bell,
    // the puja vessels. Drawn with the shell, not as interior props: the doorway has no leaf, so
    // the cella is in view from the whole forecourt anyway, and its five materials merge into the
    // shell's batches instead of five more (and their shadow passes; P10.6 draw-call budget).
    {
      id: 'stone',
      asset: 'mdl/sindoor-stone-01',
      position: [-16.2, FLOOR_Y, 0],
      yawDeg: 90,
    },
    diya(DIYA_SHRINE, 90),
    {
      asset: 'mdl/garland-01',
      position: [-16.75, r4(FLOOR_Y + 1.75), 0],
      yawDeg: 90,
      collider: 'none',
    },
    {
      id: 'bell-5',
      asset: 'mdl/temple-bell-01',
      position: [INNER_BELL.x, ROOF_Y - 0.15, 0],
      yawDeg: 90,
      scale: INNER_BELL.scale,
      collider: 'none',
    },
    {
      asset: 'mdl/brass-vessels-01',
      position: [-15.45, FLOOR_Y, 0.85],
      yawDeg: 90,
      collider: 'none',
    },
    // The bells on the beam.
    ...BELLS.map((b, i) => ({
      id: `bell-${i + 1}`,
      asset: 'mdl/temple-bell-01',
      position: [BEAM.x, BEAM.y, b.z] as V3,
      yawDeg: 90,
      scale: b.scale,
      collider: 'none' as const,
    })),
    // The donation box south of the door; lamps either side of the door, along the platform's edge
    // and on the gateposts.
    {
      id: 'donation-box',
      asset: 'mdl/donation-box-01',
      position: [-12.45, PLATFORM.top, -1.55],
      yawDeg: 90,
    },
    ...DIYA_DOOR.map((at) => diya(at)),
    ...DIYA_EDGE.map((at) => diya(at)),
    ...DIYA_GATE.map((at) => diya(at)),
    // The peepal on its chabutra, a diya at its foot.
    {
      id: 'peepal',
      asset: 'mdl/peepal-01',
      position: [PEEPAL.x, PEEPAL.top, PEEPAL.z],
      collider: 'none',
    },
    diya(DIYA_PEEPAL, PEEPAL_DIYA_YAW),
  ],
  // Four lamps, so every quality tier from Medium (four pool slots) keeps them all lit without
  // swapping as the player walks; the other diyas burn as flames only. A lamp's pool is a
  // downward cone, so the cella's and the door's stand ~2 m over their diyas (brighter, to make up
  // the distance; the door's 0.9 m out from the wall, or it burns a hot spot on the stone) to light
  // the room and the doorway as a flame on the floor would.
  lights: [
    {
      id: 'shrine-diya',
      kind: 'oil-lamp',
      position: [-15.2, r4(FLOOR_Y + 2), -0.1],
      intensity: 6,
      rangeM: 5,
    },
    {
      id: 'door-diya',
      kind: 'oil-lamp',
      position: [r4(FRONT_X + 0.9), r4(PLATFORM.top + 1.9), DIYA_DOOR_S[2]],
      intensity: 6,
      interior: false,
    },
    // The gateposts' lamps: what the lane sees of the mandir at night. Dimmer than a lone diya:
    // the lamps' haze swells round the walker passing between them.
    ...DIYA_GATE.map((at, i) => ({
      id: `gate-diya-${i === 0 ? 's' : 'n'}`,
      kind: 'oil-lamp' as const,
      position: flame(at, 90),
      intensity: 2.5,
      interior: false,
    })),
  ],
  markers: {
    // In the forecourt inside the gate, facing the shrine.
    mandir: { position: [-4.6, 0, 0], yawDeg: 90 },
    // On the platform before the bells, facing them (the beam 1 m ahead).
    bells: { position: [-9.4, PLATFORM.top, 0], yawDeg: 90 },
    // In the cella, facing the stone.
    shrine: { position: [-14.1, FLOOR_Y, 0], yawDeg: 90 },
  },
  interactables: [
    ...BELLS.map((b, i) => ({
      id: `bell-${i + 1}`,
      kind: 'bell',
      // The bell's body (the model hangs 0.14–0.39 m below its hook, × its scale).
      position: [BEAM.x, r4(BEAM.y - 0.27 * b.scale), b.z] as V3,
      yawDeg: 90,
    })),
    {
      id: 'bell-5',
      kind: 'bell',
      position: [INNER_BELL.x, r4(ROOF_Y - 0.15 - 0.27 * INNER_BELL.scale), 0],
      yawDeg: 90,
    },
  ],
  colliders: [
    // The peepal's trunk (the model itself doesn't collide).
    {
      center: [PEEPAL.x + 0.03, PEEPAL.top + 1.5, PEEPAL.z + 0.01],
      half: [0.42, 1.5, 0.42],
      surface: 'wood',
    },
  ],
  decals: [
    {
      id: 'name-board',
      kind: 'board',
      position: [FRONT_X, PLATFORM.top + 2.54, 0],
      yawDeg: 90,
      sizeM: [1.3, 0.38],
      paint: '#b8441a',
      lines: [
        { text: 'श्री भैरव मंदिर', size: 0.62 },
        { text: 'कालाघाट', size: 0.3 },
      ],
    },
    {
      id: 'daan-patra',
      kind: 'board',
      position: [-12.314, PLATFORM.top + 0.355, -1.55],
      yawDeg: 90,
      sizeM: [0.2, 0.07],
      paint: '#d9a520',
      lines: [{ text: 'दान पात्र', size: 0.9 }],
    },
    {
      id: 'shoes',
      kind: 'board',
      position: [PLATFORM.x0 + PLATFORM.w + 0.12, 0.28, 3.4],
      yawDeg: 90,
      sizeM: [0.9, 0.3],
      paint: '#d9d0b8',
      lines: [{ text: 'जूते यहाँ उतारें', size: 0.8 }],
    },
  ],
};

export const MANDIR_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
