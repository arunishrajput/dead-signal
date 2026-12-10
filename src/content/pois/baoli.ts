import type { PoiPrefab, PoiPrefabInput } from '../schemas/prefab.schema';
import { PoiPrefabSchema } from '../schemas/prefab.schema';

/**
 * The baoli (P17.1; GDD §2.3, §4 Night 3, §8.1, §14): the Rawats' stepwell below the haveli's
 * terrace, where Kamini drowned herself in 1979 and became the Chudail; the cholera of 1986 was
 * seeded from its water. A walled tank of coursed grey stone standing on the pad at the foot of the
 * spur's south-east face, moss in its joints; on its north-west corner a slate-roofed pavilion on
 * four stone posts, where the haveli's long stone stair comes down the bank to the rim. Inside, the
 * flights go down along the walls from landing to landing: west, south, east, then the last along
 * the north wall to the floor. A sluice valve's iron hand-wheel stands at each landing's wall; a
 * small empty niche is cut in the west wall over the top landing. At the floor a red chunni is
 * snagged on the lowest step, a dented brass lota lies in the silt and leaves, and on the back wall,
 * scratched into the stone at chest height, the lullaby's frequency: `११७०`. Nothing worse (GDD
 * §14). No lights; no Listeners (nobody was here that night).
 *
 * **Frame:** the POI isn't turned: local = world − (660, 220), +x east, +z north, y 0 the pad
 * (21.68 m; the haveli's pad is 18.5449 m above it, its terrace's flags 0.05 m over that). The
 * water the orchestrator draws fills the tank's inner footprint, x and z −5…+5, from the floor (y 0;
 * its flags 2 cm up) to its level: full 5.0, 3.4, 1.8, dry 0.1. Rim (the pavilion's floor) 6.6;
 * `landing-1` 5.2, `landing-2` 3.6, `landing-3` 2.0. Flights 1.8 m wide, each a kit flight on solid
 * stone (the void under each filled with 0.5 m blocks up to its line of nosings' foot): `flight-0`
 * the west strip x −5…−3.2, rim → landing-1 descending south (z 5 → 2.6); `flight-1` the south strip
 * z −5…−3.2, descending east (x −3.2 → −0.5); `flight-2` the east strip x 3.2…5, descending north
 * (z −3.2 → −0.5); `flight-3` the north strip z 3.2…5, descending west (x 3.2 → −0.1) to the floor.
 * The landings are the strips' solid tops, 1.8 m deep against their walls, each taking its corner.
 * The tank's walls are two layers (the inner one's weathered face toward the water; the west one's
 * cut through for the niche). The haveli's stair belongs here: x −5…−3.2, from the pavilion's north
 * edge (z 9.5, 6.6) up to a landing (z 27.5…31, at the terrace's height) that meets the terrace's
 * parapet gap (haveli x 34.9…36.9, z −9); 70 steps at 33.7° on stepped stone blocks, always above
 * the bank (the terrain under it rises 0 → 16.9 m; the landing's slab is buried a little where the
 * bank meets the terrace). Slots: `slate` only (stone, flags, roofs), `concrete` (the niche's sill
 * and slab edges): the baoli draws two kit meshes.
 */

type V3 = [number, number, number];
type Pieces = NonNullable<PoiPrefabInput['pieces']>;
type Props = NonNullable<PoiPrefabInput['props']>;

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** The haveli's pad above this one, m (both natural: `terrain.height` at their centres). */
const HAVELI_ABOVE = 18.5449;
/** The terrace's flags (the haveli's y 0.05) in this frame. */
const TERRACE_Y = r4(HAVELI_ABOVE + 0.05);

const INNER = 5;
const RIM = 6.6;
const L1 = 5.2;
const L2 = 3.6;
const L3 = 2.0;
const FLOOR = 0.02;
/** The strips' depth (the flights' width, the landings' depth), the walls' two layers. */
const STRIP = 1.8;
const IN_WALL = 0.3;
const OUT_WALL = 0.7;
const S = r4(INNER - STRIP); // 3.2
/** The pavilion's platform over the NW corner, its four posts and roof. */
const PAV = { x0: -6, x1: -2.2, z0: 6, z1: 9.5, postH: 3.0 } as const;
/** The haveli's stair: its foot on the pavilion's north edge, its top at the landing. */
const STAIR = { x0: -5, z0: PAV.z1, z1: 27.5, landingZ1: 31 } as const;
/** The haveli's stair's stepped flanks: their thickness, their height over its line. */
const PARAPET = { thicknessM: 0.25, overM: 0.75 } as const;

type Side = 'south' | 'north' | 'east' | 'west';

/**
 * An axis-aligned stone block or wall from a…b along x (at z = fixed) or along z (at x = fixed),
 * `thickness` across, from `y` up `height`, its kit outside face (weathered) toward `out`.
 */
function stone(
  id: string,
  along: 'x' | 'z',
  fixed: number,
  a: number,
  b: number,
  out: Side,
  height: number,
  thickness: number,
  y = 0,
  openings?: NonNullable<Extract<Pieces[number]['spec'], { kind: 'wall' }>['openings']>,
): Pieces[number] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const frame =
    along === 'x'
      ? out === 'south'
        ? { position: [lo, y, fixed] as V3, yawDeg: 0 }
        : { position: [hi, y, fixed] as V3, yawDeg: 180 }
      : out === 'east'
        ? { position: [fixed, y, lo] as V3, yawDeg: -90 }
        : { position: [fixed, y, hi] as V3, yawDeg: 90 };
  return {
    id,
    spec: {
      kind: 'wall',
      width: r4(hi - lo),
      height: r4(height),
      thickness: r4(thickness),
      plinth: false,
      outside: 'stone',
      inside: 'stone',
      ...(openings ? { openings } : {}),
    },
    ...frame,
  };
}

/** A flagged slab from (x0, z0) to (x1, z1), its top at `top`. */
const slab = (
  id: string,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  top: number,
  thickness: number,
): Pieces[number] => ({
  id,
  spec: {
    kind: 'slab',
    width: r4(x1 - x0),
    depth: r4(z1 - z0),
    thickness,
    top: 'slate',
    bottom: 'slate',
    outdoor: true,
  },
  position: [x0, top, z0],
});

/**
 * A flight: the kit's stair (it climbs its local +z from `foot` at `base` by `rise` over `run`,
 * `width` along its local +x, turned `yawDeg`) and the 0.5 m stone blocks filling the void under
 * it, each up to the line of the stair's inner corners at its low end (below the treads and the
 * ramp the player walks on), from `blockBase`.
 */
function flight(
  id: string,
  foot: readonly [number, number],
  base: number,
  yawDeg: number,
  width: number,
  rise: number,
  run: number,
  steps: number,
  o: { readonly blockBase?: number; readonly parapets?: boolean } = {},
): Pieces {
  const blockBase = o.blockBase ?? base;
  const a = (yawDeg * Math.PI) / 180;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  const out: Pieces = [
    {
      id,
      spec: {
        kind: 'stairs',
        width,
        rise: r4(rise),
        run: r4(run),
        steps,
        slot: 'slate',
        outdoor: true,
      },
      position: [foot[0], r4(base), foot[1]],
      yawDeg,
    },
  ];
  const seg = 0.5;
  const n = Math.ceil(run / seg - 1e-6);
  for (let k = 0; k < n; k++) {
    const z0 = k * seg;
    const z1 = Math.min(run, z0 + seg);
    const top = base + (z0 * rise) / run;
    const height = top - blockBase;
    if (height < 0.05) continue;
    const mid = (z0 + z1) / 2;
    // A wall across the flight (its local x the flight's), centred on the segment's middle.
    out.push({
      id: `${id}-fill-${k}`,
      spec: {
        kind: 'wall',
        width,
        height: r4(height),
        thickness: r4(z1 - z0),
        plinth: false,
        outside: 'stone',
        inside: 'stone',
      },
      position: [r4(foot[0] + mid * sin), r4(blockBase), r4(foot[1] + mid * cos)],
      yawDeg,
    });
    if (!o.parapets) continue;
    // Stepped stone flanks each side, from the block's base to 0.75 m over the stair's line at the
    // segment's high end (no ledge either side: the navmesh keeps the flight's full width).
    const flank = r4(base + (z1 * rise) / run + PARAPET.overM - blockBase);
    for (const [side, x] of [
      ['l', -PARAPET.thicknessM / 2],
      ['r', width + PARAPET.thicknessM / 2],
    ] as const) {
      out.push({
        id: `${id}-flank-${side}-${k}`,
        spec: {
          kind: 'wall',
          width: r4(z1 - z0),
          height: flank,
          thickness: PARAPET.thicknessM,
          plinth: false,
          outside: 'stone',
          inside: 'stone',
        },
        // Along the flight (the wall's local x is the flight's local z: turned −90° from it).
        position: [
          r4(foot[0] + x * cos + z0 * sin),
          r4(blockBase),
          r4(foot[1] - x * sin + z0 * cos),
        ],
        yawDeg: yawDeg - 90,
      });
    }
  }
  return out;
}

const PIECES: Pieces = [
  // ── The floor, the tank's walls (outer layers out, inner layers toward the water) ──
  slab('floor', -INNER, -INNER, INNER, INNER, FLOOR, 0.2),
  stone('wall-north', 'x', r4(INNER + IN_WALL + OUT_WALL / 2), -6, 6, 'north', RIM, OUT_WALL),
  stone('wall-south', 'x', r4(-INNER - IN_WALL - OUT_WALL / 2), -6, 6, 'south', RIM, OUT_WALL),
  stone('wall-east', 'z', r4(INNER + IN_WALL + OUT_WALL / 2), -5.3, 5.3, 'east', RIM, OUT_WALL),
  stone('wall-west', 'z', r4(-INNER - IN_WALL - OUT_WALL / 2), -5.3, 5.3, 'west', RIM, OUT_WALL),
  stone('lining-north', 'x', r4(INNER + IN_WALL / 2), -5.3, 5.3, 'south', RIM, IN_WALL),
  stone('lining-south', 'x', r4(-INNER - IN_WALL / 2), -5.3, 5.3, 'north', RIM, IN_WALL),
  stone('lining-east', 'z', r4(INNER + IN_WALL / 2), -INNER, INNER, 'west', RIM, IN_WALL),
  // The west lining runs north from the south wall: the niche over landing-1 (z −1.5…−0.9).
  stone('lining-west', 'z', r4(-INNER - IN_WALL / 2), -INNER, INNER, 'east', RIM, IN_WALL, 0, [
    {
      kind: 'window',
      x: 3.5,
      width: 0.6,
      sill: 5.75,
      height: 0.5,
      glass: false,
      frame: false,
      shutters: 'none',
      bars: false,
    },
  ]),
  // ── The strips: solid stone under each landing and flight ──
  stone('strip-west', 'z', r4(-INNER + STRIP / 2), -INNER, INNER, 'east', L1, STRIP),
  stone('strip-south', 'x', r4(-INNER + STRIP / 2), -S, INNER, 'north', L2, STRIP),
  stone('strip-east', 'z', r4(INNER - STRIP / 2), -S, INNER, 'west', L3, STRIP),
  // ── The flights ──
  // flight-0: the west strip, from the rim down to landing-1 (descending south).
  ...flight('flight-0', [-INNER, 2.6], L1, 0, STRIP, RIM - L1, 2.4, 8),
  // flight-1: the south strip, landing-1 → landing-2 (descending east).
  ...flight('flight-1', [-0.5, -INNER], L2, -90, STRIP, L1 - L2, 2.7, 9),
  // flight-2: the east strip, landing-2 → landing-3 (descending north).
  ...flight('flight-2', [INNER, -0.5], L3, 180, STRIP, L2 - L3, 2.7, 9),
  // flight-3: the north strip, landing-3 → the floor (descending west).
  ...flight('flight-3', [-0.1, INNER], FLOOR, 90, STRIP, L3 - FLOOR, 3.3, 11),
  // ── The pavilion: its platform on the NW corner, a low parapet, four posts, beams, a roof ──
  stone('pavilion', 'x', r4((PAV.z0 + PAV.z1) / 2), PAV.x0, PAV.x1, 'north', RIM, PAV.z1 - PAV.z0),
  stone('pav-parapet-west', 'z', r4(PAV.x0 + 0.125), 5.3, PAV.z1, 'west', 0.6, 0.25, RIM),
  stone('pav-parapet-east', 'z', r4(PAV.x1 - 0.125), 6.0, PAV.z1, 'east', 0.6, 0.25, RIM),
  stone('pav-parapet-nw', 'x', r4(PAV.z1 - 0.125), PAV.x0, -5.0, 'north', 0.6, 0.25, RIM),
  stone('pav-parapet-ne', 'x', r4(PAV.z1 - 0.125), -3.2, PAV.x1, 'north', 0.6, 0.25, RIM),
  ...(
    [
      [-5.75, 5.45],
      [-2.45, 5.45],
      [-5.75, 9.2],
      [-2.45, 9.2],
    ] as const
  ).map(([x, z], i) =>
    stone(`post-${i + 1}`, 'x', z, r4(x - 0.175), r4(x + 0.175), 'south', PAV.postH, 0.35, RIM),
  ),
  stone('beam-south', 'x', 5.45, -5.925, -2.275, 'south', 0.25, 0.3, r4(RIM + PAV.postH - 0.25)),
  stone('beam-north', 'x', 9.2, -5.925, -2.275, 'north', 0.25, 0.3, r4(RIM + PAV.postH - 0.25)),
  stone('beam-west', 'z', -5.75, 5.6, 9.05, 'west', 0.25, 0.3, r4(RIM + PAV.postH - 0.25)),
  stone('beam-east', 'z', -2.45, 5.6, 9.05, 'east', 0.25, 0.3, r4(RIM + PAV.postH - 0.25)),
  {
    id: 'pavilion-roof',
    spec: {
      kind: 'roof',
      style: 'slate',
      shape: 'gable',
      width: 3.65,
      depth: 4.1,
      pitchDeg: 30,
      overhang: 0.3,
      infill: 'none',
      wall: 0.35,
    },
    position: [-5.925, r4(RIM + PAV.postH), 5.275],
  },
  // ── The haveli's stair up the bank, its landing at the terrace on a buried block, parapets ──
  ...flight(
    'stair',
    [STAIR.x0, STAIR.z0],
    RIM,
    0,
    STRIP,
    TERRACE_Y - RIM,
    STAIR.z1 - STAIR.z0,
    70,
    { blockBase: 0, parapets: true },
  ),
  slab('landing', -5.1, STAIR.z1, -3.1, STAIR.landingZ1, TERRACE_Y, 0.3),
  stone(
    'landing-block',
    'z',
    -4.1,
    STAIR.z1,
    STAIR.landingZ1,
    'east',
    r4(TERRACE_Y - 0.3 - 15),
    2.0,
    15,
  ),
  stone('landing-wall-west', 'z', -5.2, STAIR.z1, STAIR.landingZ1, 'west', 0.8, 0.2, TERRACE_Y),
  stone('landing-wall-east', 'z', -3.0, STAIR.z1, STAIR.landingZ1, 'east', 0.8, 0.2, TERRACE_Y),
];

/** Each valve's wheel stands 0.95 m over its foot; its bracket meets the wall 0.2 m behind. */
const VALVES: readonly { id: string; at: V3; yawDeg: number }[] = [
  { id: 'valve-1', at: [-4.8, L1, 0.8], yawDeg: 90 },
  { id: 'valve-2', at: [2.2, L2, -4.8], yawDeg: 0 },
  { id: 'valve-3', at: [4.8, L3, 2.2], yawDeg: -90 },
];

const PROPS: Props = [
  ...VALVES.map((v) => ({
    id: v.id,
    asset: 'mdl/sluice-valve-01',
    position: v.at,
    yawDeg: v.yawDeg,
    box: { center: [0, 0.5, 0] as V3, half: [0.12, 0.5, 0.12] as V3 },
  })),
  // The red chunni over the lowest step's nose (its riser at x −0.1), trailing west on the floor.
  {
    id: 'chunni',
    asset: 'mdl/chunni-01',
    position: [-0.1, FLOOR, 3.75],
    yawDeg: -90,
    collider: 'none',
  },
  // Silt, leaves and the dented lota where the water left them.
  { asset: 'mdl/baoli-silt-01', position: [0.6, FLOOR, -0.6], yawDeg: 20, collider: 'none' },
];

const input: PoiPrefabInput = {
  id: 'prefab:baoli',
  poi: 'poi:baoli',
  pieces: PIECES,
  props: PROPS,
  markers: {
    // In the pavilion at the rim, looking down into the tank.
    top: { position: [-4.1, RIM, 6.2], yawDeg: -33 },
    'landing-1': { position: [-4.0, L1, -0.3], yawDeg: -90 },
    'landing-2': { position: [1.5, L2, -4.1], yawDeg: 180 },
    'landing-3': { position: [4.1, L3, 1.0], yawDeg: 90 },
    bottom: { position: [0, FLOOR, 0], yawDeg: 0 },
    // On each flight's top step (level with its landing), facing down it.
    'flight-1': { position: [-3.05, L1, -4.1], yawDeg: -90 },
    'flight-2': { position: [4.1, L2, -3.05], yawDeg: 180 },
    'flight-3': { position: [3.05, L3, 4.1], yawDeg: 90 },
    // On the floor at flight-3's foot, facing the offering.
    steps: { position: [-1.7, FLOOR, 4.4], yawDeg: -90 },
    // The floor's far corner from the steps, facing them: where she rises.
    kamini: { position: [2.55, FLOOR, -2.55], yawDeg: 149 },
    // Before the scratched numbers (1.8 m), facing them.
    lullaby: { position: [0, FLOOR, -1.4], yawDeg: 0 },
    // Resting spots: the niche over landing-1, flight-3's second step.
    'collectible-1': { position: [r4(-INNER - IN_WALL / 2), 5.75, -1.2], yawDeg: 90 },
    'collectible-2': { position: [0.35, r4(FLOOR + (2 * (L3 - FLOOR)) / 11), 4.6], yawDeg: 0 },
  },
  // P17.1 (orchestrator): the PHC's notice of August 1986, left in the top landing's niche.
  items: [
    {
      id: 'baoli-notice',
      document: 'doc:baoli-notice',
      position: [r4(-INNER - IN_WALL / 2), 5.75, -1.2],
      yawDeg: 90,
    },
  ],
  interactables: [
    ...VALVES.map((v) => ({
      id: v.id,
      kind: 'valve',
      position: [v.at[0], r4(v.at[1] + 0.95), v.at[2]] as V3,
      yawDeg: v.yawDeg,
    })),
    // Where the payal and a diya are left: the floor at flight-3's foot, beside the chunni.
    { id: 'offering', kind: 'offering', position: [-0.45, FLOOR, 4.72], yawDeg: -90 },
  ],
  decals: [
    // Scratched into the back wall (the south strip's face) at chest height: a paper decal in the
    // stone's own grey (the schema has no carved kind), its numbers in pale scratches.
    {
      id: 'lullaby',
      kind: 'poster',
      position: [0, 1.52, -S],
      sizeM: [0.9, 0.9],
      paint: '#46453f',
      lines: [
        { text: '·', size: 0.06 },
        { text: '११७०', size: 0.78 },
      ],
    },
  ],
};

export const BAOLI_PREFAB: PoiPrefab = PoiPrefabSchema.parse(input);
