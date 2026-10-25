/**
 * An authored heightfield (ARCHITECTURE §10.3): a noise landscape shaped by a bowl, raised along
 * ridges, stepped in terrace zones, flattened on pads, graded under roads and cut by river
 * channels, plus a blend of 4 ground materials for splatting. Pure and deterministic: the same
 * spec gives the same numbers in a worker, on the main thread and in tests.
 *
 * Composition order (each step sees the previous result):
 * 1. natural = bowl rim + hills + rim mountains (all domain-warped), shifted so `datum` is 0;
 *    ridges raise it (smooth max); detail noise on top.
 * 2. terraces quantize it into steps inside their zones.
 * 3. pads flatten it to their heights (a smooth ring back to the ground).
 * 4. roads force their carriageway and verges to the road's height, with cuttings and
 *    embankments no steeper than `embankment.slope` (a cone around the road).
 * 5. channels cut a flat bed and steepening walls (smooth min), last, so a river runs under the
 *    road at a bridge instead of being dammed by it.
 */
import { createSimplex2, fbm2, ridged2, warp2 } from './noise';
import type { SegmentInput } from './segment-grid';
import { buildSegmentGrid, createNearestByOwner, nearestByOwner } from './segment-grid';
import type { Polyline } from './spline';
import { catmullRom } from './spline';

export type TerrainPoint = readonly [number, number];
/** Weights of the 4 ground materials; the caller decides what each channel means. */
export type GroundWeights = readonly [number, number, number, number];

export type TerrainNoiseLayer = {
  readonly amplitudeM: number;
  readonly wavelengthM: number;
  readonly octaves: number;
  readonly gain: number;
  readonly lacunarity: number;
};

export type TerrainSpec = {
  readonly seed: number;
  readonly halfExtentM: number;
  /** The natural height here becomes 0. */
  readonly datum: TerrainPoint;
  readonly bowl: {
    readonly center: TerrainPoint;
    readonly exponent: number;
    readonly innerRadiusM: number;
    readonly outerRadiusM: number;
    /** Rim heights at evenly spaced compass directions, starting at N (+z), clockwise. */
    readonly rimHeightsM: readonly number[];
    /** Hollows in the valley floor fill up to this height (relative to the datum). */
    readonly floorM: number;
  };
  readonly hills: TerrainNoiseLayer;
  readonly mountains: TerrainNoiseLayer;
  readonly detail: TerrainNoiseLayer;
  readonly warp: { readonly amplitudeM: number; readonly wavelengthM: number };
  /** Zones where the hills and mountains are damped to `keep` (a smooth pass, a town site). */
  readonly calm: readonly {
    readonly center: TerrainPoint;
    readonly radiusM: number;
    readonly blendM: number;
    readonly keep: number;
  }[];
  readonly ridges: readonly {
    readonly points: readonly TerrainPoint[];
    readonly crestM: number;
    readonly halfWidthM: number;
  }[];
  readonly terraces: readonly {
    readonly center: TerrainPoint;
    readonly radiusM: number;
    readonly blendM: number;
    readonly stepM: number;
    /** Fraction of each step taken by the riser (the rest is flat). */
    readonly riserFraction: number;
  }[];
  readonly pads: readonly {
    readonly center: TerrainPoint;
    /** Null: the natural height at the centre. */
    readonly heightM: number | null;
    readonly radiusM: number;
    readonly blendM: number;
    readonly ground: GroundWeights;
  }[];
  readonly roads: readonly {
    /** `[x, z]` or `[x, z, y]` control points; see `createTerrain` for how heights are found. */
    readonly points: readonly (readonly number[])[];
    readonly widthM: number;
    readonly shoulderM: number;
    /** Length of the moving average that evens out the road's grade. */
    readonly gradeSmoothingM: number;
    /** Steepest grade (rise per meter) the road is held to, except where pins demand more. */
    readonly maxGrade: number;
    readonly ground: GroundWeights;
  }[];
  readonly embankment: {
    /** Steepest cutting or embankment beside a road (rise per meter). */
    readonly slope: number;
    /** Roads stop reshaping the ground this far beyond their verges (deeper cuts end in a cliff). */
    readonly maxM: number;
  };
  readonly channels: readonly {
    /**
     * `[x, z, bedHeightM]` from upstream to downstream. The bed is also kept at least `depthM`
     * below the lowest natural ground beside it and never rises downstream.
     */
    readonly points: readonly (readonly [number, number, number])[];
    readonly depthM: number;
    readonly widthM: number;
    readonly bankM: number;
    /** Wall rise per meter at the bank; `wallCurve` steepens it with distance (a gorge). */
    readonly wallSlope: number;
    readonly wallCurve: number;
    /** Rock relief added to the walls (the mountain noise), growing over the first tens of m. */
    readonly wallRoughnessM: number;
    readonly ground: GroundWeights;
  }[];
  readonly ground: {
    readonly default: GroundWeights;
    readonly zones: readonly {
      readonly center: TerrainPoint;
      readonly radiusM: number;
      readonly blendM: number;
      readonly weights: GroundWeights;
    }[];
  };
};

/** One terrain sample: height and normalized ground weights. Reuse it across calls. */
export type TerrainSample = { height: number; readonly ground: Float64Array };

export function createTerrainSample(): TerrainSample {
  return { height: 0, ground: new Float64Array(4) };
}

/** A road's centerline after compilation: dense points with the road's height at each. */
export type TerrainRoadLine = {
  readonly line: Polyline;
  readonly heights: Float64Array;
  readonly widthM: number;
  readonly shoulderM: number;
};

/** A channel's centerline after compilation: dense points with the bed height at each. */
export type TerrainChannelLine = {
  readonly line: Polyline;
  readonly beds: Float64Array;
  readonly widthM: number;
};

/**
 * Distances from a point to each road's and channel's centerline, in spec order (∞ where a feature
 * has no influence: beyond a road's embankment reach, or past a channel's walls). Reuse it.
 */
export type TerrainFeatures = {
  readonly roadDistanceM: Float64Array;
  readonly channelDistanceM: Float64Array;
};

export function createTerrainFeatures(spec: TerrainSpec): TerrainFeatures {
  return {
    roadDistanceM: new Float64Array(spec.roads.length),
    channelDistanceM: new Float64Array(spec.channels.length),
  };
}

export type Terrain = {
  readonly spec: TerrainSpec;
  /** Final height at (x, z). */
  height(x: number, z: number): number;
  /** Height and ground weights together (chunk generation). */
  sample(x: number, z: number, out: TerrainSample): TerrainSample;
  /** Distances to the roads and channels (scatter masks, surfaces under foot). */
  features(x: number, z: number, out: TerrainFeatures): TerrainFeatures;
  /** Step 1 only: the natural ground before terraces, pads, roads and channels. */
  naturalHeight(x: number, z: number): number;
  /** Each pad's height (authored, or the natural height at its centre). */
  readonly padHeights: readonly number[];
  readonly roads: readonly TerrainRoadLine[];
  readonly channels: readonly TerrainChannelLine[];
};

const ROAD_SPACING_M = 2;
const CHANNEL_SPACING_M = 8;
const RIDGE_SPACING_M = 10;
/** Smoothing radius of the ridge max and the channel min (bank tops), m. */
const RIDGE_BLEND_M = 12;
/** Smoothing of the valley floor's fill, m. */
const FLOOR_BLEND_M = 8;
/** Fraction of a ridge's half-width where its effect starts fading out. */
const RIDGE_FADE_FROM = 0.85;
const CHANNEL_BLEND_M = 3;
/** Largest smooth-clamp radius at the top of a road cutting or embankment, m. */
const EMBANKMENT_ROUND_M = 1.5;
/** Ground blend widths beyond a road's verge and a river's bank, m. */
const SHOULDER_FADE_M = 2;
const BANK_FADE_M = 3;
/** Bed plus channel walls rise above any terrain this far out; a safe upper bound on heights. */
const CHANNEL_REACH_LIMIT_M = 900;
/** How far beyond the bank the bed looks for lower ground, and the window it looks along, m. */
const BED_SIDE_PROBE_M = 20;
const BED_WINDOW_M = 80;
/** Distance from the water over which channel walls gain their full roughness, m. */
const WALL_ROUGH_RAMP_M = 40;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = (x - e0) / (e1 - e0);
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Polynomial smooth minimum (Quilez): min(a, b), rounded over a band of width k. */
function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** Uniform Catmull-Rom through p1 → p2 (C1 interpolation of the rim heights). */
function cubic(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  return (
    0.5 *
    (2 * p1 +
      (p2 - p0) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t2 * t)
  );
}

/**
 * Compiles a spec into a sampler. Road heights are found once here: a control point with a y
 * keeps it, one inside a pad takes the pad's height, the rest follow the natural ground; the
 * dense centerline is then evened out by a moving average (`gradeSmoothingM`), with points on
 * pads and authored points pinned.
 */
export function createTerrain(spec: TerrainSpec): Terrain {
  const { seed } = spec;
  const warpNoise = createSimplex2(seed, 'terrain', 'warp');
  const hillsNoise = createSimplex2(seed, 'terrain', 'hills');
  const mountainNoise = createSimplex2(seed, 'terrain', 'mountains');
  const detailNoise = createSimplex2(seed, 'terrain', 'detail');
  const fbmOf = (layer: TerrainNoiseLayer) => ({
    octaves: layer.octaves,
    frequency: 1 / layer.wavelengthM,
    gain: layer.gain,
    lacunarity: layer.lacunarity,
  });
  const hillsFbm = fbmOf(spec.hills);
  const mountainFbm = fbmOf(spec.mountains);
  const detailFbm = fbmOf(spec.detail);
  // warp2 offsets its two fields by constants in input units, so it is fed coordinates in
  // wavelengths (where those offsets decorrelate the fields) and scaled back.
  const warpLambda = spec.warp.wavelengthM;
  const warpOptions = { octaves: 2, amplitude: spec.warp.amplitudeM / warpLambda };
  const warped = { x: 0, y: 0 };
  /** The ridged mountain noise (0–1) of the last `landscape` call, reused for channel walls. */
  let lastRidged = 0;

  const { bowl } = spec;
  const rims = bowl.rimHeightsM;
  const rimCount = rims.length;
  const rim = (i: number): number => rims[((i % rimCount) + rimCount) % rimCount] ?? 0;
  const invP = 1 / bowl.exponent;

  /** The rim mask (0 on the valley floor, 1 on the rim) of the last `landscape` call. */
  let lastRim = 0;
  /** Bowl + hills + mountains, before the datum shift. */
  const landscape = (x: number, z: number): number => {
    warp2(warpNoise, x / warpLambda, z / warpLambda, warpOptions, warped);
    const wx = warped.x * warpLambda;
    const wz = warped.y * warpLambda;
    const dx = wx - bowl.center[0];
    const dz = wz - bowl.center[1];
    const r = (Math.abs(dx) ** bowl.exponent + Math.abs(dz) ** bowl.exponent) ** invP;
    const m = smoothstep(bowl.innerRadiusM, bowl.outerRadiusM, r);
    lastRim = m;
    // atan2(x, z): 0 at N (+z), growing clockwise (towards +x = E).
    let theta = Math.atan2(dx, dz);
    if (theta < 0) theta += 2 * Math.PI;
    const f = (theta / (2 * Math.PI)) * rimCount;
    const i = Math.floor(f);
    const rimH = cubic(rim(i - 1), rim(i), rim(i + 1), rim(i + 2), f - i);
    const hills = fbm2(hillsNoise, wx, wz, hillsFbm) * spec.hills.amplitudeM;
    lastRidged = ridged2(mountainNoise, wx, wz, mountainFbm);
    let rough = hills + lastRidged * spec.mountains.amplitudeM * m;
    for (const zone of spec.calm) {
      const w = 1 - smoothstep(zone.radiusM, zone.radiusM + zone.blendM, dist(x, z, zone.center));
      if (w > 0) rough *= 1 - (1 - zone.keep) * w;
    }
    return rimH * m + rough;
  };
  const datumShift = landscape(spec.datum[0], spec.datum[1]);

  // Ridges: dense crest lines in a grid.
  const ridgeSegments: SegmentInput[] = [];
  spec.ridges.forEach((ridge, owner) => {
    pushSegments(
      ridgeSegments,
      catmullRom(ridge.points, RIDGE_SPACING_M),
      null,
      owner,
      ridge.halfWidthM,
    );
  });
  const ridgeGrid = buildSegmentGrid(ridgeSegments, spec.halfExtentM + 64, 64);
  const ridgeNearest = createNearestByOwner(spec.ridges.length);

  const natural = (x: number, z: number): number => {
    let h = landscape(x, z) - datumShift;
    // Alluvial floor: hollows fill up to the floor level, on the valley floor only.
    h += (smax(h, bowl.floorM, FLOOR_BLEND_M) - h) * (1 - lastRim);
    if (spec.ridges.length > 0) {
      nearestByOwner(ridgeGrid, x, z, ridgeNearest);
      for (let k = 0; k < spec.ridges.length; k++) {
        const ridge = spec.ridges[k];
        const d2 = ridgeNearest.distance2[k] ?? Number.POSITIVE_INFINITY;
        if (!ridge || d2 >= ridge.halfWidthM * ridge.halfWidthM) continue;
        // A cosine shoulder: the crest height on the line, back to 0 at halfWidthM. The smooth
        // max can lift the ground a little even where the ridge is lower, so its effect fades
        // out before the edge (no step where the ridge stops being evaluated).
        const t = Math.sqrt(d2) / ridge.halfWidthM;
        const raised = smax(h, ridge.crestM * 0.5 * (1 + Math.cos(Math.PI * t)), RIDGE_BLEND_M);
        h += (raised - h) * (1 - smoothstep(RIDGE_FADE_FROM, 1, t));
      }
    }
    return h + fbm2(detailNoise, x, z, detailFbm) * spec.detail.amplitudeM;
  };

  const padHeights = spec.pads.map((pad) => pad.heightM ?? natural(pad.center[0], pad.center[1]));

  // Roads: dense centerlines with heights.
  const roads: TerrainRoadLine[] = [];
  for (const road of spec.roads) roads.push(compileRoad(road, spec, padHeights, roads, natural));
  const roadSegments: SegmentInput[] = [];
  roads.forEach((road, owner) => {
    const reach = road.widthM / 2 + road.shoulderM + spec.embankment.maxM;
    pushSegments(roadSegments, road.line, road.heights, owner, reach);
  });
  const roadGrid = buildSegmentGrid(roadSegments, spec.halfExtentM + 64, 32);
  const roadNearest = createNearestByOwner(roads.length);

  // Channels: dense beds; the walls reach until they clear any terrain.
  const channelSegments: SegmentInput[] = [];
  const channels: TerrainChannelLine[] = [];
  spec.channels.forEach((channel, owner) => {
    const line = catmullRom(channel.points, CHANNEL_SPACING_M);
    const beds = compileBed(channel, line, natural);
    channels.push({ line, beds, widthM: channel.widthM });
    const reach = channel.widthM / 2 + wallReach(channel, CHANNEL_REACH_LIMIT_M);
    pushSegments(channelSegments, line, beds, owner, reach);
  });
  const channelGrid = buildSegmentGrid(channelSegments, spec.halfExtentM + 64, 64);
  const channelNearest = createNearestByOwner(spec.channels.length);

  const evaluate = (x: number, z: number, out: TerrainSample | null): number => {
    const ground = out?.ground;
    if (ground) for (let c = 0; c < 4; c++) ground[c] = spec.ground.default[c] ?? 0;
    if (ground) {
      for (const zone of spec.ground.zones) {
        const w = 1 - smoothstep(zone.radiusM, zone.radiusM + zone.blendM, dist(x, z, zone.center));
        if (w > 0) mixInto(ground, zone.weights, w);
      }
    }

    let h = natural(x, z);
    const ridged = lastRidged;

    for (const zone of spec.terraces) {
      const w = 1 - smoothstep(zone.radiusM, zone.radiusM + zone.blendM, dist(x, z, zone.center));
      if (w <= 0) continue;
      const f = h / zone.stepM;
      const q = Math.floor(f);
      const riser = smoothstep(1 - zone.riserFraction, 1, f - q);
      h += ((q + riser) * zone.stepM - h) * w;
    }

    for (let k = 0; k < spec.pads.length; k++) {
      const pad = spec.pads[k];
      if (!pad) continue;
      const w = 1 - smoothstep(pad.radiusM, pad.radiusM + pad.blendM, dist(x, z, pad.center));
      if (w <= 0) continue;
      h += ((padHeights[k] ?? 0) - h) * w;
      if (ground) mixInto(ground, pad.ground, w);
    }

    if (roads.length > 0) {
      nearestByOwner(roadGrid, x, z, roadNearest);
      const { slope, maxM } = spec.embankment;
      // The first road whose carriageway holds the point owns it: later roads (a lane joining
      // the highway) leave it exactly as that road set it.
      let owned = false;
      for (let k = 0; k < roads.length; k++) {
        const road = roads[k];
        const d2 = roadNearest.distance2[k] ?? Number.POSITIVE_INFINITY;
        if (!road || !Number.isFinite(d2)) continue;
        const d = Math.sqrt(d2);
        const core = road.widthM / 2 + road.shoulderM;
        const y = roadNearest.value[k] ?? 0;
        if (owned) {
          // Ground only: the owner already shaped this point.
        } else if (d <= core) {
          h = y;
          owned = true;
        } else if (d < core + maxM) {
          // Keep within a cone around the road; round the bank top as the cone widens.
          const reach = slope * (d - core);
          const round = Math.min(EMBANKMENT_ROUND_M, reach);
          h = smax(y - reach, smin(h, y + reach, round), round);
        }
        if (ground && d < core + SHOULDER_FADE_M) {
          const roadGround = spec.roads[k]?.ground;
          if (roadGround)
            mixInto(ground, roadGround, 1 - smoothstep(core, core + SHOULDER_FADE_M, d));
        }
      }
    }

    if (spec.channels.length > 0) {
      nearestByOwner(channelGrid, x, z, channelNearest);
      for (let k = 0; k < spec.channels.length; k++) {
        const channel = spec.channels[k];
        const d2 = channelNearest.distance2[k] ?? Number.POSITIVE_INFINITY;
        if (!channel || !Number.isFinite(d2)) continue;
        const d = Math.sqrt(d2);
        const bed = channelNearest.value[k] ?? 0;
        const beyond = Math.max(0, d - channel.widthM / 2);
        const rough = ridged * channel.wallRoughnessM * smoothstep(0, WALL_ROUGH_RAMP_M, beyond);
        const target = bed + beyond * (channel.wallSlope + channel.wallCurve * beyond) + rough;
        h = smin(h, target, CHANNEL_BLEND_M);
        if (ground) {
          const bankEdge = channel.widthM / 2 + channel.bankM;
          const w = 1 - smoothstep(bankEdge, bankEdge + BANK_FADE_M, d);
          if (w > 0) mixInto(ground, channel.ground, w);
        }
      }
    }

    if (ground && out) {
      const sum = (ground[0] ?? 0) + (ground[1] ?? 0) + (ground[2] ?? 0) + (ground[3] ?? 0);
      if (sum > 0) for (let c = 0; c < 4; c++) ground[c] = (ground[c] ?? 0) / sum;
      out.height = h;
    }
    return h;
  };

  return {
    spec,
    height: (x, z) => evaluate(x, z, null),
    sample: (x, z, out) => {
      evaluate(x, z, out);
      return out;
    },
    features: (x, z, out) => {
      if (roads.length > 0) nearestByOwner(roadGrid, x, z, roadNearest);
      for (let k = 0; k < out.roadDistanceM.length; k++) {
        out.roadDistanceM[k] = Math.sqrt(roadNearest.distance2[k] ?? Number.POSITIVE_INFINITY);
      }
      if (spec.channels.length > 0) nearestByOwner(channelGrid, x, z, channelNearest);
      for (let k = 0; k < out.channelDistanceM.length; k++) {
        out.channelDistanceM[k] = Math.sqrt(
          channelNearest.distance2[k] ?? Number.POSITIVE_INFINITY,
        );
      }
      return out;
    },
    naturalHeight: natural,
    padHeights,
    roads,
    channels,
  };
}

function dist(x: number, z: number, p: TerrainPoint): number {
  return Math.hypot(x - p[0], z - p[1]);
}

function mixInto(ground: Float64Array, weights: GroundWeights, w: number): void {
  for (let c = 0; c < 4; c++) {
    const g = ground[c] ?? 0;
    ground[c] = g + ((weights[c] ?? 0) - g) * w;
  }
}

/** Distance beyond the bed at which a channel's walls exceed `heightM` above the bed. */
function wallReach(
  channel: { readonly wallSlope: number; readonly wallCurve: number },
  heightM: number,
): number {
  const { wallSlope: a, wallCurve: b } = channel;
  // Solve b·d² + a·d = heightM for d ≥ 0.
  return b > 0 ? (-a + Math.sqrt(a * a + 4 * b * heightM)) / (2 * b) : heightM / a;
}

function pushSegments(
  out: SegmentInput[],
  line: Polyline,
  values: Float64Array | null,
  owner: number,
  reachM: number,
): void {
  for (let i = 0; i < line.count - 1; i++) {
    out.push({
      ax: line.x[i] ?? 0,
      az: line.z[i] ?? 0,
      bx: line.x[i + 1] ?? 0,
      bz: line.z[i + 1] ?? 0,
      va: values?.[i] ?? 0,
      vb: values?.[i + 1] ?? 0,
      owner,
      reachM,
    });
  }
}

/** Dense road centerline and its heights (see `createTerrain`). */
function compileRoad(
  road: TerrainSpec['roads'][number],
  spec: TerrainSpec,
  padHeights: readonly number[],
  earlier: readonly TerrainRoadLine[],
  natural: (x: number, z: number) => number,
): TerrainRoadLine {
  const line = catmullRom(road.points, ROAD_SPACING_M);
  const n = line.count;
  const heights = new Float64Array(n);
  const pinned = new Float64Array(n).fill(Number.NaN);
  for (let i = 0; i < n; i++) {
    const x = line.x[i] ?? 0;
    const z = line.z[i] ?? 0;
    heights[i] = natural(x, z);
    spec.pads.forEach((pad, k) => {
      if (dist(x, z, pad.center) <= pad.radiusM) pinned[i] = padHeights[k] ?? 0;
    });
    // A junction: on an earlier road's graded core, this road takes that road's height.
    for (const other of earlier) {
      const y = heightOnRoad(other, x, z);
      if (y !== null) pinned[i] = y;
    }
    const u = line.u[i] ?? 0;
    const authored = Number.isInteger(u) ? road.points[u]?.[2] : undefined;
    if (authored !== undefined) pinned[i] = authored;
  }
  // Even out the ground's grade: three box-filter passes ≈ a Gaussian.
  const half = Math.max(1, Math.round(road.gradeSmoothingM / ROAD_SPACING_M / 2));
  const prefix = new Float64Array(n + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) prefix[i + 1] = (prefix[i] ?? 0) + (heights[i] ?? 0);
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, i - half);
      const hi = Math.min(n - 1, i + half);
      heights[i] = ((prefix[hi + 1] ?? 0) - (prefix[lo] ?? 0)) / (hi - lo + 1);
    }
  }
  // Pins (pads, authored heights) are met exactly: their offsets from the smoothed ground are
  // spread linearly along the road between pins (held flat before the first and after the last).
  const offsets = new Float64Array(n);
  for (let i = 0; i < n; i++) offsets[i] = (pinned[i] ?? 0) - (heights[i] ?? 0);
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    if (i < n && Number.isNaN(pinned[i] ?? Number.NaN)) continue;
    const a = prev >= 0 ? (offsets[prev] ?? 0) : null;
    const b = i < n ? (offsets[i] ?? 0) : null;
    const sa = prev >= 0 ? (line.s[prev] ?? 0) : 0;
    const sb = i < n ? (line.s[i] ?? 0) : 0;
    for (let k = prev + 1; k < i; k++) {
      const offset =
        a !== null && b !== null
          ? a + ((b - a) * ((line.s[k] ?? 0) - sa)) / (sb - sa)
          : (a ?? b ?? 0);
      heights[k] = (heights[k] ?? 0) + offset;
    }
    if (i < n) heights[i] = pinned[i] ?? 0;
    prev = i;
  }
  limitGrade(heights, pinned, line.s, road.maxGrade);
  return { line, heights, widthM: road.widthM, shoulderM: road.shoulderM };
}

/**
 * Holds a profile to `maxGrade` while meeting every pin: clamp into the band the pins allow, then
 * take the mean of a forward and a backward slope-limiting pass, so climbs are cut in below the
 * ground as much as they are built up above it. Pins win where they demand a steeper grade.
 */
function limitGrade(
  heights: Float64Array,
  pinned: Float64Array,
  s: Float64Array,
  maxGrade: number,
): void {
  const n = heights.length;
  const isPinned = (i: number): boolean => !Number.isNaN(pinned[i] ?? Number.NaN);
  // The band every pin allows at this grade: max/min over pins of pin ∓ grade · distance
  // (two sweeps each way). Clamping into it first lets the passes below meet every pin.
  const low = new Float64Array(n).fill(Number.NEGATIVE_INFINITY);
  const high = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  for (const dir of [1, -1]) {
    let lo = Number.NEGATIVE_INFINITY;
    let hi = Number.POSITIVE_INFINITY;
    for (let k = 0; k < n; k++) {
      const i = dir > 0 ? k : n - 1 - k;
      const j = i - dir;
      if (k > 0) {
        const step = maxGrade * Math.abs((s[i] ?? 0) - (s[j] ?? 0));
        lo -= step;
        hi += step;
      }
      if (isPinned(i)) {
        lo = Math.max(lo, pinned[i] ?? 0);
        hi = Math.min(hi, pinned[i] ?? 0);
      }
      low[i] = Math.max(low[i] ?? lo, lo);
      high[i] = Math.min(high[i] ?? hi, hi);
    }
  }
  for (let i = 0; i < n; i++) {
    if (isPinned(i)) continue;
    const lo = low[i] ?? 0;
    const hi = high[i] ?? 0;
    // Pins too far apart for the grade invert the band: split the difference there.
    heights[i] = lo > hi ? 0.5 * (lo + hi) : Math.min(hi, Math.max(lo, heights[i] ?? 0));
  }
  const forward = Float64Array.from(heights);
  const backward = Float64Array.from(heights);
  const limit = (y: Float64Array, i: number, j: number): void => {
    if (isPinned(i)) return;
    const step = maxGrade * Math.abs((s[i] ?? 0) - (s[j] ?? 0));
    const ref = y[j] ?? 0;
    y[i] = Math.min(ref + step, Math.max(ref - step, y[i] ?? 0));
  };
  for (let i = 1; i < n; i++) limit(forward, i, i - 1);
  for (let i = n - 2; i >= 0; i--) limit(backward, i, i + 1);
  for (let i = 0; i < n; i++) heights[i] = 0.5 * ((forward[i] ?? 0) + (backward[i] ?? 0));
}

/** The road's height at (x, z) if that point is on its graded core (carriageway and verges). */
function heightOnRoad(road: TerrainRoadLine, x: number, z: number): number | null {
  const { line, heights } = road;
  const reach = road.widthM / 2 + road.shoulderM;
  let best = reach * reach;
  let found: number | null = null;
  for (let i = 0; i < line.count - 1; i++) {
    const ax = line.x[i] ?? 0;
    const az = line.z[i] ?? 0;
    const dx = (line.x[i + 1] ?? 0) - ax;
    const dz = (line.z[i + 1] ?? 0) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    const ex = x - (ax + t * dx);
    const ez = z - (az + t * dz);
    const d2 = ex * ex + ez * ez;
    if (d2 <= best) {
      best = d2;
      const ya = heights[i] ?? 0;
      found = ya + t * ((heights[i + 1] ?? 0) - ya);
    }
  }
  return found;
}

/**
 * A channel's bed along its dense line: the authored profile, lowered to `depthM` below the
 * lowest natural ground across the channel (centre and both banks, smoothed along it), then made
 * non-increasing downstream so water never runs uphill.
 */
function compileBed(
  channel: TerrainSpec['channels'][number],
  line: Polyline,
  natural: (x: number, z: number) => number,
): Float64Array {
  const n = line.count;
  const beds = new Float64Array(n);
  const ground = new Float64Array(n);
  const side = channel.widthM / 2 + channel.bankM + BED_SIDE_PROBE_M;
  for (let i = 0; i < n; i++) {
    const u = line.u[i] ?? 0;
    const k = Math.min(Math.floor(u), channel.points.length - 2);
    const a = channel.points[k]?.[2] ?? 0;
    const b = channel.points[k + 1]?.[2] ?? a;
    beds[i] = a + (b - a) * (u - k);
    // Probe straight across the channel (perpendicular to the local direction).
    const j0 = Math.max(0, i - 1);
    const j1 = Math.min(n - 1, i + 1);
    const dx = (line.x[j1] ?? 0) - (line.x[j0] ?? 0);
    const dz = (line.z[j1] ?? 0) - (line.z[j0] ?? 0);
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * side;
    const nz = (dx / len) * side;
    const x = line.x[i] ?? 0;
    const z = line.z[i] ?? 0;
    ground[i] = Math.min(natural(x, z), natural(x + nx, z + nz), natural(x - nx, z - nz));
  }
  // Running minimum over a window, so a dip just beside the line still counts.
  const half = Math.max(1, Math.round(BED_WINDOW_M / CHANNEL_SPACING_M / 2));
  let lowest = Number.POSITIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    let low = Number.POSITIVE_INFINITY;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
      low = Math.min(low, ground[j] ?? low);
    }
    lowest = Math.min(lowest, beds[i] ?? 0, low - channel.depthM);
    beds[i] = lowest;
  }
  return beds;
}
