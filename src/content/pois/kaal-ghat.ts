import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * Kaal Ghat and the bargad (P17.2; GDD §2.3, §3, §4 Night 4, §6.2, §8.2, §8.5, §13, §14): the
 * town's cremation ground on the Syahi Gad's east bank, where in August 1986 the cholera dead were
 * burned for a week without proper rites and rose as the Pishach, and the great banyan in which a
 * tantrik bound the Vetala three centuries ago. A terrace of flagstones and packed ash at the
 * pad's level; from its south-west edge the ghat: wide stone steps in two flights with a landing,
 * between two stone bastions, down the gorge's wall to the river's dry bed. Along the bank five
 * raised pyre platforms with charcoal and grey ash, one still smouldering ("the fires here never
 * quite went out"); broken pots beside them. In the north-east the keeper's stone hut (a cot, a
 * lantern, his shelf) and an open tin wood shed with the pyre wood stacked under it; at the
 * entrance, where the ghat road comes in, a small iron bell on a post that mourners rang. In the
 * south-east the bargad: a trunk of fused stems, limbs reaching out over the terrace, pillar roots,
 * aerial roots hanging like ropes, kalava threads and cloth strips tied round it. No bodies, no
 * remains: the charred logs and the ash carry it (GDD §14: the horror is that the rites were
 * denied). Night 4 is the new moon: it reads by torchlight and the embers' glow.
 *
 * **Frame:** the POI isn't turned, so local = world − (460, −360): +x east, +z north, y 0 the pad
 * (natural, −2.694; flat out to the bank). The ghat road comes in from local (−8.5, 32.8) and ends
 * at the centre (its carriageway kept clear). The bank runs NNW–SSE (x −25.8 at z 0, −20.8 at
 * z −20, −19 at z −30) and the gorge's wall drops ~10.5 m to the bed (no water: the river is its
 * dry bed, the mist lies on it). The ghat stands where the bank runs nearly north–south, square to
 * the axes (so the Listeners' floors fit): its steps 10 m wide (z −34 … −24) from a head platform at
 * x −20.5 down 34 risers of 0.309 m (treads 0.33) with a landing at −5.2 to an apron on the bed at
 * −10.45; the bastions (x −35 … −17.5) close the voids under the flights. The bargad (two models,
 * `mdl/bargad-01` and its crown `mdl/bargad-leaves-01`, at one origin) stands at (17, −17) turned
 * −70°, so its hanging limb (the model's +X) reaches north-north-east and the Vetala, under it, faces
 * west-north-west toward the terrace (`vetala-hang`).
 */

type V3 = [number, number, number];
type Pieces = NonNullable<PoiPrefabInput['pieces']>;
type Props = NonNullable<PoiPrefabInput['props']>;

const r3 = (v: number): number => Math.round(v * 1e3) / 1e3;

// ── The plan (POI-local metres) ─────────────────────────────────────────────────────────────

/** The flagstones' top over the pad. */
const FLAGS = 0.05;
/** The ghat: steps between z −34 and −24 (the flights 10.2 wide, 5 cm into each bastion). */
const STEPS = { z0: -34.0, z1: -24.0 } as const;
const HEAD = { x0: -20.5, x1: -17.5 } as const;
const RISERS = 17;
const FLIGHT = { rise: 5.25, run: 5.61 } as const;
const LANDING = { x0: -27.91, x1: -26.11, top: r3(FLAGS - FLIGHT.rise) } as const;
const APRON = { x0: -35.0, x1: -33.52, top: r3(LANDING.top - FLIGHT.rise) } as const;
/** The bastions' outer faces; they stand from below the bed to the flagstones. */
const BASTION = { x0: -35.0, x1: -17.5, bottom: -10.9 } as const;
const BASTION_N = { z0: -24.0, z1: -21.4 } as const;
const BASTION_S = { z0: -36.6, z1: -34.0 } as const;

/** The pyres along the bank, pyre-1 (the smouldering one) nearest the ghat. */
const PYRES: readonly (readonly [number, number])[] = [
  [-13.0, -18.0],
  [-14.5, -11.5],
  [-16.0, -5.0],
  [-17.5, 1.5],
  [-19.0, 8.0],
];

/** The keeper's hut (4 × 3 m, stone, its door on the west wall) and the wood shed (5 × 3 m). */
const HUT = { x0: 8, z0: 12, w: 4, d: 3, storey: 2.6, wall: 0.35 } as const;
const SHED = { x0: 7.1, x1: 11.9, z0: 6.1, z1: 8.9, low: 2.3 } as const;
const SHED_HIGH = r3(SHED.low + (12.1 - SHED.x0) * Math.tan((12 * Math.PI) / 180));

/** The bell on its post at the road's west verge, where it comes onto the terrace. */
const BELL_POST: V3 = [-11.8, 0, 26.5];
/** The bell's body: the model's bell hangs 0.36 m out front (+z, turned to face the road), 1.95 m up. */
const BELL: V3 = [r3(BELL_POST[0] + 0.36), 1.95, BELL_POST[2]];

/** The bargad: its trunk's centre and its turn (the model's +Z toward the terrace). */
const BARGAD = { x: 17, z: -17, yawDeg: -70 } as const;
/** In the bargad's model frame (glTF): where the Vetala hangs (the hanging limb's underside). */
const HANG_MODEL = { x: 4.8, y: 5.5, z: 0.8 } as const;
/** The pillar roots' feet in the model frame (glTF x, z) and their radius at the foot. */
const PILLARS: readonly (readonly [number, number, number])[] = [
  [10.12, 0.04, 0.29],
  [4.1, -5.14, 0.37],
  [6.85, -7.33, 0.34],
  [-0.85, -6.09, 0.39],
  [-0.75, -8.78, 0.37],
  [-5.27, -3.05, 0.26],
  [-9.25, -5.7, 0.29],
  [-6.04, 2.16, 0.36],
  [-8.74, 3.93, 0.38],
  [-2.92, 4.67, 0.37],
  [-3.98, 8.02, 0.28],
  [2.63, 5.85, 0.31],
  [3.44, 8.3, 0.29],
];

/** A point in the bargad's model frame (glTF x, z) in the POI's (the prop turned by its yaw). */
function fromBargad(x: number, z: number): [number, number] {
  const a = (BARGAD.yawDeg * Math.PI) / 180;
  return [
    r3(BARGAD.x + x * Math.cos(a) + z * Math.sin(a)),
    r3(BARGAD.z - x * Math.sin(a) + z * Math.cos(a)),
  ];
}

const HANG = fromBargad(HANG_MODEL.x, HANG_MODEL.z);
/** The Vetala faces the model's +Z: the direction (sin yaw, cos yaw) in the POI's frame. */
const HANG_FACING: [number, number] = [
  Math.sin((BARGAD.yawDeg * Math.PI) / 180),
  Math.cos((BARGAD.yawDeg * Math.PI) / 180),
];
/** The `bargad` marker: 9 m before the hanging point along its facing, looking back at it. */
const BARGAD_MARK: [number, number] = [
  r3(HANG[0] + 9 * HANG_FACING[0]),
  r3(HANG[1] + 9 * HANG_FACING[1]),
];

// ── Pieces ───────────────────────────────────────────────────────────────────────────────

/** A kit wall of coursed stone (slate faces both sides, no plinth). */
function stoneWall(
  id: string,
  position: V3,
  yawDeg: number,
  width: number,
  height: number,
  thickness: number,
) {
  return {
    id,
    spec: {
      kind: 'wall' as const,
      width: r3(width),
      height: r3(height),
      thickness,
      plinth: false,
      outside: 'slate' as const,
      inside: 'slate' as const,
    },
    position,
    yawDeg,
  };
}

/** A flagstone slab (slate top) over x0 … x1, z0 … z1, its top at `top`. */
function flags(
  id: string,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  top: number,
  thickness: number,
) {
  return {
    id,
    spec: {
      kind: 'slab' as const,
      width: r3(x1 - x0),
      depth: r3(z1 - z0),
      thickness,
      top: 'slate' as const,
      bottom: 'concrete' as const,
      outdoor: true,
    },
    position: [x0, top, z0] as V3,
  };
}

/**
 * A bastion beside the steps: its top a flagstone slab at the terrace's level (a 0.3 m coping
 * over the walls), coursed-stone walls under it on its south, north and river (west) faces down
 * past the bed (its east end is in the bank), a low parapet along its river end.
 */
function bastion(id: string, z0: number, z1: number): Pieces {
  const { x0, x1, bottom } = BASTION;
  const t = 0.4;
  const h = r3(FLAGS - 0.3 - bottom);
  return [
    flags(`${id}-top`, x0, x1, z0, z1, FLAGS, 0.3),
    stoneWall(`${id}-south`, [x0, bottom, r3(z0 + t / 2)], 0, x1 - x0, h, t),
    stoneWall(`${id}-north`, [x1, bottom, r3(z1 - t / 2)], 180, x1 - x0, h, t),
    stoneWall(`${id}-west`, [r3(x0 + t / 2), bottom, r3(z1 - t)], 90, z1 - z0 - 2 * t, h, t),
    stoneWall(`${id}-parapet`, [r3(x0 + 0.15), FLAGS, r3(z1 - 0.1)], 90, z1 - z0 - 0.2, 0.6, 0.3),
  ];
}

/** A flight of the ghat: climbing east (+x) from its foot at `x` and `y`, 10.2 m wide. */
function flight(id: string, x: number, y: number) {
  return {
    id,
    spec: {
      kind: 'stairs' as const,
      width: 10.2,
      rise: FLIGHT.rise,
      run: FLIGHT.run,
      steps: RISERS,
      slot: 'slate' as const,
      outdoor: true,
    },
    // Turned 90°: the climb (+z) runs east and the width (+x) south, from z −23.9.
    position: [x, y, -23.9] as V3,
    yawDeg: 90,
  };
}

/** A square wooden post (a kit wall of wood). */
function post(id: string, x: number, z: number, height: number) {
  return {
    id,
    spec: {
      kind: 'wall' as const,
      width: 0.12,
      height,
      thickness: 0.12,
      plinth: false,
      outside: 'wood' as const,
      inside: 'wood' as const,
    },
    position: [x, 0, r3(z - 0.06)] as V3,
    yawDeg: -90,
  };
}

const PIECES: Pieces = [
  // The terrace's flagstones round the pyres and before the ghat's head (each inside the bank).
  flags('flags-a', -19.5, -8, -21, -8, FLAGS, 0.25),
  flags('flags-b', -21.5, -9, -8, 4, FLAGS, 0.25),
  flags('flags-c', -23.5, -10, 4, 14, FLAGS, 0.25),
  flags('flags-d', -17.5, -8, -36.6, -21, FLAGS, 0.25),
  // The ghat: the head platform, the flights and the landing between the bastions, the apron on
  // the bed.
  flags('ghat-head', HEAD.x0, HEAD.x1, STEPS.z0, STEPS.z1, FLAGS, 2.6),
  flight('ghat-upper', r3(HEAD.x0 - FLIGHT.run), LANDING.top),
  flags('ghat-landing', LANDING.x0, LANDING.x1, STEPS.z0, STEPS.z1, LANDING.top, 5.6),
  flight('ghat-lower', r3(LANDING.x0 - FLIGHT.run), APRON.top),
  flags('ghat-apron', APRON.x0, APRON.x1, STEPS.z0, STEPS.z1, APRON.top, 0.5),
  ...bastion('bastion-n', BASTION_N.z0, BASTION_N.z1),
  ...bastion('bastion-s', BASTION_S.z0, BASTION_S.z1),
  // The wood shed: a cement floor (dry wood; no grass through it), four posts, a tin back wall, a
  // tin lean-to low over the back (east).
  {
    id: 'shed-floor',
    spec: { kind: 'slab', width: 5.0, depth: 3.0, thickness: 0.12, top: 'concrete', outdoor: true },
    position: [7.0, 0.03, 6.0],
  },
  post('shed-post-sw', SHED.x0, SHED.z0, SHED_HIGH),
  post('shed-post-nw', SHED.x0, SHED.z1, SHED_HIGH),
  post('shed-post-se', SHED.x1, SHED.z0, SHED.low),
  post('shed-post-ne', SHED.x1, SHED.z1, SHED.low),
  {
    id: 'shed-back',
    spec: {
      kind: 'wall',
      width: 3,
      height: SHED.low,
      thickness: 0.03,
      plinth: false,
      outside: 'tin',
      inside: 'tin',
    },
    position: [12.0, 0, 9.0],
    yawDeg: 90,
  },
  {
    id: 'shed-roof',
    spec: {
      kind: 'roof',
      style: 'tin',
      shape: 'lean-to',
      width: 3.4,
      depth: 5.2,
      pitchDeg: 12,
      overhang: 0.15,
      infill: 'none',
    },
    position: [12.1, SHED.low, 5.8],
    yawDeg: -90,
  },
];

// ── Props ───────────────────────────────────────────────────────────────────────────────

/** A pyre: the platform alone collides (0.45 m: too high to step onto), not its spilt ash. */
const pyre = (at: readonly [number, number], embers: boolean, id: string) => ({
  id,
  asset: embers ? 'mdl/pyre-embers-01' : 'mdl/pyre-01',
  position: [at[0], FLAGS, at[1]] as V3,
  box: { center: [0, 0.45, 0] as V3, half: [1.28, 0.45, 1.03] as V3 },
});

const pots = (x: number, z: number, yawDeg: number) => ({
  asset: 'mdl/clay-pots-broken-01',
  position: [x, FLAGS, z] as V3,
  yawDeg,
  collider: 'none' as const,
});

const PROPS: Props = [
  // The pyres, pyre-1 the one still smouldering; broken pots beside three of them.
  ...PYRES.map((p, i) => pyre(p, i === 0, `pyre-${i + 1}`)),
  pots(-11.3, -19.6, 30),
  pots(-12.6, -9.9, 200),
  pots(-15.6, 3.2, 110),
  // The bargad and its crown, at one origin.
  {
    id: 'bargad',
    asset: 'mdl/bargad-01',
    position: [BARGAD.x, 0, BARGAD.z],
    yawDeg: BARGAD.yawDeg,
    collider: 'none',
  },
  {
    asset: 'mdl/bargad-leaves-01',
    position: [BARGAD.x, 0, BARGAD.z],
    yawDeg: BARGAD.yawDeg,
    collider: 'none',
  },
  // The bell on its post, turned to the road.
  { id: 'bell', asset: 'mdl/ghat-bell-01', position: BELL_POST, yawDeg: 90 },
  // The wood shed: pyre wood stacked against its back wall (the hide spot), more beside it, a
  // rotting garland hung along its front.
  {
    id: 'woodpile',
    asset: 'mdl/woodpile-01',
    position: [11.4, 0.03, 7.5],
    box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
  },
  {
    asset: 'mdl/woodpile-01',
    position: [9.9, 0, 10.0],
    yawDeg: 90,
    box: { center: [0, 0.45, 0], half: [0.6, 0.45, 0.95] },
  },
  { asset: 'mdl/sacks-01', position: [8.0, 0.03, 8.3], yawDeg: 15 },
  // Ramdeen's transistor on the shed's floor by its front post (the Listeners' heads turn to it).
  {
    id: 'radio',
    asset: 'mdl/radio-transistor-01',
    position: [7.4, 0.03, 8.45],
    yawDeg: -100,
    collider: 'none',
  },
  {
    asset: 'mdl/garland-01',
    position: [SHED.x0 - 0.05, r3(SHED_HIGH - 0.1), 7.5],
    yawDeg: -90,
    collider: 'none',
  },
  // The keeper's hut: his cot along the north wall, a stool with the lantern, his shelf (where
  // his ledger of the burned is kept: `collectible-1`), a garland over the door.
  { id: 'charpai', asset: 'mdl/charpai-01', position: [10.6, 0.02, 14.3], interior: true },
  { asset: 'mdl/stool-wood-01', position: [9.05, 0.02, 14.35], interior: true },
  {
    id: 'lantern',
    asset: 'mdl/lantern-hurricane-01',
    position: [9.05, 0.47, 14.35],
    collider: 'none',
    interior: true,
  },
  { id: 'shelf', asset: 'mdl/shelf-wood-01', position: [10.6, 0.02, 12.32], interior: true },
  {
    asset: 'mdl/garland-01',
    position: [7.8, 2.2, 13.45],
    yawDeg: -90,
    scale: 0.8,
    collider: 'none',
  },
];

// ── Colliders: the bargad's trunk (an octagon of two boxes) and its pillar roots ──────────────

const COLLIDERS: NonNullable<PoiPrefabInput['colliders']> = [
  { center: [BARGAD.x, 3, BARGAD.z], half: [1.9, 3, 1.9], yawDeg: BARGAD.yawDeg, surface: 'wood' },
  {
    center: [BARGAD.x, 3, BARGAD.z],
    half: [1.9, 3, 1.9],
    yawDeg: BARGAD.yawDeg + 45,
    surface: 'wood',
  },
  ...PILLARS.map(([x, z, r]) => {
    const [px, pz] = fromBargad(x, z);
    return {
      center: [px, 2.75, pz] as V3,
      half: [r3(r * 0.8), 2.75, r3(r * 0.8)] as V3,
      yawDeg: BARGAD.yawDeg,
      surface: 'wood' as const,
    };
  }),
];

const input: PoiPrefabInput = {
  id: 'prefab:kaal-ghat',
  poi: 'poi:kaal-ghat',
  buildings: [
    {
      // The keeper's hut: coursed stone, lime-washed inside, a slate gable; its door on the west
      // (the left edge's wall runs north → south, x from its north end), a small barred hole in
      // the back.
      id: 'hut',
      position: [HUT.x0, 0, HUT.z0],
      footprint: [HUT.w, HUT.d],
      storeys: [
        {
          height: HUT.storey,
          thickness: HUT.wall,
          enterable: true,
          reverb: 'room',
          plinth: false,
          outside: 'slate',
          inside: 'paint',
          openings: {
            left: [
              {
                kind: 'door',
                x: 1.1,
                width: 0.9,
                height: 1.9,
                door: { id: 'hut', state: 'closed', hinge: 'left', creak: 1 },
              },
            ],
            right: [
              {
                kind: 'window',
                x: 1.2,
                width: 0.6,
                sill: 1.2,
                height: 0.5,
                bars: true,
                glass: false,
                shutters: 'none',
              },
            ],
          },
        },
      ],
      roof: { style: 'slate', pitchDeg: 22, overhangM: 0.3, infill: 'slate' },
      paint: { color: '#8a8478', peel: 0.3, inside: '#b9b19c' },
    },
  ],
  pieces: PIECES,
  props: PROPS,
  lights: [
    // The embers: a dim, restless orange over the smouldering pyre (a wick lamp's pool, stood
    // above the coals so its cone takes in the platform and the flags round it); it also drives
    // the coals' glow.
    {
      id: 'embers',
      kind: 'oil-lamp',
      position: [PYRES[0]?.[0] ?? 0, 2.1, PYRES[0]?.[1] ?? 0],
      color: '#ff6a1f',
      intensity: 9,
      rangeM: 7,
      flicker: 0.9,
      interior: false,
    },
    // The keeper's lantern, cold: a script may light it.
    { id: 'hut-lamp', kind: 'lantern', position: [9.05, 0.75, 14.35], on: false },
  ],
  markers: {
    // On the road where it comes onto the terrace, facing the ghat (south-south-west).
    entrance: { position: [-7.3, 0, 28.0], yawDeg: 12.5 },
    // The terrace's middle, between the pyres and the road's end, facing the river.
    terrace: { position: [-5.0, 0, -4.0], yawDeg: 90 },
    // At the steps' head and on the apron at their foot (the lowest dry step), facing the river.
    'ghat-top': { position: [-19.6, FLAGS, -29.0], yawDeg: 90 },
    'ghat-bottom': { position: [-34.3, APRON.top, -29.0], yawDeg: 90 },
    // 9 m before the hanging point, facing it (yaw −70: toward (+0.94, −0.34)).
    bargad: { position: [BARGAD_MARK[0], 0, BARGAD_MARK[1]], yawDeg: -70 },
    // Under the hanging limb at its underside, 5.5 m up: the hanging pose's origin (its hooked
    // feet); facing the `bargad` marker (yaw 110: toward (−0.94, +0.34)). The model faces its
    // +Z, so placed with three's rotation.y = yawDeg + 180 (the prop yaw −70) it faces this way.
    'vetala-hang': { position: [HANG[0], HANG_MODEL.y, HANG[1]], yawDeg: 110 },
    // Before each pyre on its terrace side, facing it.
    ...Object.fromEntries(
      PYRES.map(([x, z], i) => [
        `pyre-${i + 1}`,
        { position: [r3(x + 2.3), FLAGS, z] as V3, yawDeg: 90 },
      ]),
    ),
    // Inside the hut by its door, facing the cot.
    hut: { position: [9.0, 0.02, 13.1], yawDeg: -90 },
    // The pack: on the pad's open ground 27–30 m from the terrace's middle, at the trees' edge to
    // the north (either side of the road), the east and the south; each with open ground to it.
    'pack-1': { position: [4.0, 0, 23.5], yawDeg: 180 },
    'pack-2': { position: [23.0, 0, 2.0], yawDeg: -90 },
    'pack-3': { position: [-2.0, 0, -31.0], yawDeg: 0 },
    'pack-4': { position: [-17.0, 0, 21.0], yawDeg: 160 },
    // Resting spots: the hut's shelf, the ghat's landing, a pyre platform's edge (pyre-3).
    'collectible-1': { position: [10.6, 0.941, 12.34], yawDeg: 0 },
    'collectible-2': { position: [-27.0, LANDING.top, -26.0], yawDeg: 0 },
    'collectible-3': { position: [-14.95, r3(FLAGS + 0.462), -4.2], yawDeg: 0 },
  },
  items: [
    // An unlit mashaal lying in the wood shed.
    { id: 'mashaal', item: 'item:mashaal', position: [9.3, 0.03, 6.7], yawDeg: 70 },
    // P17.2 (orchestrator): the keeper's register of the burned, on the hut's shelf.
    {
      id: 'pyre-register',
      document: 'doc:pyre-register',
      position: [10.6, 0.941, 12.34],
      yawDeg: 0,
    },
  ],
  hideSpots: [
    // Crouched in front of the stack, inside the shed (its front faces west).
    { id: 'woodpile', kind: 'woodpile', position: [11.4, 0.03, 7.5], yawDeg: -90 },
    { id: 'under-charpai', kind: 'under-charpai', position: [10.6, 0.02, 14.3], yawDeg: 180 },
  ],
  interactables: [
    {
      id: 'pyre',
      kind: 'pyre',
      position: [PYRES[0]?.[0] ?? 0, 0.75, PYRES[0]?.[1] ?? 0],
      yawDeg: 90,
    },
    { id: 'bell', kind: 'bell', position: BELL, yawDeg: 90 },
  ],
  colliders: COLLIDERS,
  decals: [
    // The cremation ground's board over the hut's door.
    {
      id: 'hut-board',
      kind: 'board',
      position: [r3(HUT.x0 - HUT.wall / 2), 2.22, 13.45],
      yawDeg: -90,
      sizeM: [1.1, 0.28],
      paint: '#d8d0bc',
      lines: [
        { text: 'श्मशान घाट', size: 0.55 },
        { text: 'काल घाट · कालाघाट', size: 0.32 },
      ],
    },
  ],
};

export const KAAL_GHAT_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
