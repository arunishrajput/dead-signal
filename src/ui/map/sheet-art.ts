import type { RoadKind, WorldLayout } from '@content/schemas/world.schema';
import { en } from '@content/strings/en';
import type { InkStyle } from './ink';
import { hashSeed, inkPath, tremor } from './ink';
import type { SheetFrame, SheetProjection } from './projection';
import { boundsOf, sheetProjection } from './projection';
import type { Box } from './sheet-labels';
import { inBoxes, LABEL_FONT_U, placeLabels, textBox } from './sheet-labels';

/** Bhola's sheet: a square page in SVG units. */
export const SHEET: SheetFrame = { width: 1000, height: 1000, marginU: 56 };
/** Ground kept round the places when the valley is framed on the page, metres. */
const FRAME_MARGIN_M = 90;

/** The pen's hand per stroke kind. */
const RIVER_INK: InkStyle = { stepU: 9, ampU: 3, waveU: 60 };
const ROAD_INK: InkStyle = { stepU: 8, ampU: 1.6, waveU: 46 };
const EDGE_INK: InkStyle = { stepU: 14, ampU: 2.2, waveU: 90 };

/** Clearances for the scattered marks (trees, hills), sheet units. */
const CLEAR = { place: 40, road: 16, river: 22 } as const;
/** Kept clear for the heading (top right), the north arrow (bottom left) and the signature. */
const FIXED_CLEAR: readonly Box[] = [
  { x0: 700, y0: 0, x1: 1000, y1: 140 },
  { x0: 50, y0: 830, x1: 120, y1: 960 },
  { x0: 350, y0: 920, x1: 480, y1: 975 },
];
/** Round the dhaba (from its point): the tunnel's arrow and word, and the player's ring there. */
const TUNNEL_NOTE_BOX: Box = { x0: -30, y0: -30, x1: 80, y1: 82 };
/** World radius past which the scatter draws the bowl's mountains instead of trees. */
const MOUNTAIN_FROM_M = 900;
/** Inside this radius the forest is the valley bottom's banj oak (GDD §6.1), outside it pine. */
const OAK_WITHIN_M = 520;
/** Scatter grid spacing (sheet units) and the share of forest cells that get a tree. */
const SCATTER_STEP_U = 38;
const TREE_SHARE = 0.36;
/**
 * The grove's crescent round its shrine: SVG angles (0 = the sheet's right, y down) and spacing,
 * on the side away from the mandir's label (`places.ts`: to its right), at this radius.
 */
const GROVE_ARC_DEG = [95, 285] as const;
const GROVE_STEP_DEG = 24;
const GROVE_RADIUS_U = 30;
/**
 * The river's name: beside this vertex of its course (where it runs alone down the page, below
 * Kaal Ghat), level unless the river there runs within `RIVER_LABEL_MAX_DEG` of level.
 */
const RIVER_LABEL = { vertex: 9, dx: 18, dy: 12, maxDeg: 25, tiltDeg: -5 } as const;

export type SheetPoint = readonly [number, number];
/** A scattered mark: [x, y, size]. */
export type Mark = readonly [number, number, number];

export type SheetArt = {
  readonly projection: SheetProjection;
  /** The paper's worn outline. */
  readonly edge: string;
  readonly river: string;
  /** Where Bhola wrote the river's name (start of the line) and its tilt (degrees). */
  readonly riverLabel: { readonly x: number; readonly y: number; readonly deg: number };
  readonly roads: readonly { readonly id: string; readonly kind: RoadKind; readonly d: string }[];
  /** Hill humps along the ridges, one path. */
  readonly ridges: string;
  /** The bowl's mountains round the edge. */
  readonly peaks: readonly Mark[];
  /** Pines and deodars on the slopes, and the grove's. */
  readonly pines: readonly Mark[];
  /** Oaks in the valley bottom. */
  readonly oaks: readonly Mark[];
  readonly places: readonly { readonly id: string; readonly x: number; readonly y: number }[];
  /** The road's direction (degrees, sheet) at each place on a road: a bridge's span. */
  readonly roadDeg: Readonly<Record<string, number>>;
};

/** The distance from (x, y) to a polyline, sheet units. */
export function distToPolyline(x: number, y: number, line: readonly SheetPoint[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1];
    const b = line[k];
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
    const d = Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
    if (d < best) best = d;
  }
  return best;
}

/** The direction (degrees, atan2 of the sheet's y over x) of the polyline segment nearest (x, y). */
export function segmentDegAt(x: number, y: number, line: readonly SheetPoint[]): number {
  let best = Number.POSITIVE_INFINITY;
  let deg = 0;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1];
    const b = line[k];
    if (!a || !b) continue;
    const d = distToPolyline(x, y, [a, b]);
    if (d < best) {
      best = d;
      deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    }
  }
  return deg;
}

/** A unit-interval value for a scatter cell: the same every time. */
const cellRandom = (seed: number, i: number, j: number): number =>
  (tremor(seed, i * 7.31 + j * 131.7) + 1) / 2;

/** A segment's angle folded into (−90°, 90°], so text along it reads left to right. */
function readableDeg(a: SheetPoint, b: SheetPoint): number {
  let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  if (deg <= -90) deg += 180;
  return deg;
}

/**
 * Everything on Bhola's sheet that doesn't change (P11.8): the projection framing the valley's
 * places and roads, the paper's outline, the river, the roads, the ridges' hill humps, the bowl's
 * mountains and the forest's trees (deterministic scatter clear of the places, their labels, the
 * roads and the river), and each place's point. Pure; computed once per layout.
 */
export function drawSheetArt(layout: WorldLayout, frame: SheetFrame = SHEET): SheetArt {
  const worldPoints: SheetPoint[] = layout.pois.map((p) => p.position);
  for (const road of layout.roads) for (const p of road.points) worldPoints.push([p[0], p[1]]);
  const projection = sheetProjection(boundsOf(worldPoints, FRAME_MARGIN_M), frame);
  const toSheet = (x: number, z: number): SheetPoint => projection.toSheet(x, z);
  const { width: w, height: h } = frame;

  const edge = `${inkPath(
    [
      [10, 13],
      [w - 9, 8],
      [w - 12, h - 10],
      [8, h - 8],
      [10, 13],
    ],
    hashSeed('paper'),
    EDGE_INK,
  )} Z`;

  const riverLine = layout.river.points.map((p) => toSheet(p[0], p[1]));
  const river = inkPath(riverLine, hashSeed(layout.river.id), RIVER_INK);
  const rv = Math.min(RIVER_LABEL.vertex, riverLine.length - 1);
  const ra = riverLine[rv] ?? [w / 2, h / 2];
  const rb = riverLine[rv + 1] ?? riverLine[rv - 1] ?? ra;
  const along = readableDeg(ra, rb);
  const riverLabel = {
    x: ra[0] + RIVER_LABEL.dx,
    y: ra[1] + RIVER_LABEL.dy,
    deg: Math.abs(along) <= RIVER_LABEL.maxDeg ? along : RIVER_LABEL.tiltDeg,
  };

  const roadLines = layout.roads.map((r) => ({
    id: r.id,
    kind: r.kind,
    line: r.points.map((p) => toSheet(p[0], p[1])),
  }));
  const roads = roadLines.map((r) => ({
    id: r.id,
    kind: r.kind,
    d: inkPath(r.line, hashSeed(r.id), ROAD_INK),
  }));

  const places = layout.pois.map((p) => {
    const [x, y] = toSheet(p.position[0], p.position[1]);
    return { id: p.id, x, y };
  });

  const roadDeg: Record<string, number> = {};
  for (const p of places) {
    let best = Number.POSITIVE_INFINITY;
    for (const r of roadLines) {
      const d = distToPolyline(p.x, p.y, r.line);
      if (d < best && d < 6) {
        best = d;
        roadDeg[p.id] = segmentDegAt(p.x, p.y, r.line);
      }
    }
  }

  // Lettering the scatter keeps off: every label a place can get, and the river's name.
  const boxes: Box[] = [...FIXED_CLEAR];
  for (const p of places) for (const l of placeLabels(p.id)) boxes.push(textBox(p.x, p.y, l));
  boxes.push(
    textBox(riverLabel.x, riverLabel.y, {
      dx: 0,
      dy: 0,
      anchor: 'start',
      text: en.map.sheet.river,
      fontU: LABEL_FONT_U.river,
    }),
  );
  // The way on to the tunnel, written off the dhaba (`SheetBase`), and the player's ring there.
  const dhaba = places.find((p) => p.id === 'poi:dhaba');
  if (dhaba) {
    const { x0, y0, x1, y1 } = TUNNEL_NOTE_BOX;
    boxes.push({ x0: dhaba.x + x0, y0: dhaba.y + y0, x1: dhaba.x + x1, y1: dhaba.y + y1 });
  }

  const clear = (x: number, y: number, extra = 0): boolean => {
    if (x < frame.marginU * 0.6 || x > w - frame.marginU * 0.6) return false;
    if (y < frame.marginU * 0.6 || y > h - frame.marginU * 0.6) return false;
    if (inBoxes(x, y, boxes)) return false;
    for (const p of places) if (Math.hypot(p.x - x, p.y - y) < CLEAR.place + extra) return false;
    for (const r of roadLines) if (distToPolyline(x, y, r.line) < CLEAR.road + extra) return false;
    return distToPolyline(x, y, riverLine) >= CLEAR.river + extra;
  };

  let ridges = '';
  for (const ridge of layout.ridges) {
    const line = ridge.points.map((p) => toSheet(p[0], p[1]));
    const seed = hashSeed(ridge.id);
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1];
      const b = line[k];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / 30));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const x = a[0] + (b[0] - a[0]) * t + tremor(seed, j * 1.7 + k * 9) * 5;
        const y = a[1] + (b[1] - a[1]) * t + tremor(seed, j * 2.3 + k * 5) * 5;
        if (!clear(x, y, -12)) continue;
        const s = 9 + tremor(seed, j + k * 3.1) * 2.5;
        ridges += `M${(x - s).toFixed(1)} ${y.toFixed(1)} Q${x.toFixed(1)} ${(y - s * 1.1).toFixed(1)} ${(x + s).toFixed(1)} ${y.toFixed(1)} `;
      }
    }
  }

  // The scatter: a jittered grid over the page; mountains past the bowl's floor, trees in the
  // forest (none in the town, the meadows, the terraces or the scar).
  const peaks: Mark[] = [];
  const pines: Mark[] = [];
  const oaks: Mark[] = [];
  const seed = hashSeed('scatter');
  const zones = layout.biomes.zones;
  for (let j = 0; j * SCATTER_STEP_U < h; j++) {
    for (let i = 0; i * SCATTER_STEP_U < w; i++) {
      const x = (i + 0.5 + (cellRandom(seed, i, j) - 0.5) * 0.7) * SCATTER_STEP_U;
      const y = (j + 0.5 + (cellRandom(seed + 1, i, j) - 0.5) * 0.7) * SCATTER_STEP_U;
      if (!clear(x, y)) continue;
      const [wx, wz] = projection.toWorld(x, y);
      const size = 0.85 + cellRandom(seed + 2, i, j) * 0.35;
      const r = Math.hypot(wx, wz);
      if (r > MOUNTAIN_FROM_M) {
        peaks.push([x, y, size]);
        continue;
      }
      const zone = zones.find((z) => Math.hypot(wx - z.center[0], wz - z.center[1]) < z.radiusM);
      if (zone || cellRandom(seed + 3, i, j) >= TREE_SHARE) continue;
      (r < OAK_WITHIN_M ? oaks : pines).push([x, y, size]);
    }
  }
  // The sacred deodar grove (GDD §6.1): a crescent of trees close round its shrine, on the side
  // away from the shrine's label.
  for (const zone of zones) {
    if (zone.biome !== 'grove') continue;
    const [cx, cy] = toSheet(zone.center[0], zone.center[1]);
    for (let a = GROVE_ARC_DEG[0]; a <= GROVE_ARC_DEG[1]; a += GROVE_STEP_DEG) {
      const r = GROVE_RADIUS_U + tremor(seed, a) * 4;
      const x = cx + Math.cos((a * Math.PI) / 180) * r;
      const y = cy + Math.sin((a * Math.PI) / 180) * r;
      if (roadLines.some((l) => distToPolyline(x, y, l.line) < CLEAR.road - 4)) continue;
      pines.push([x, y, 0.8 + cellRandom(seed + 4, a, 0) * 0.25]);
    }
  }

  return {
    projection,
    edge,
    river,
    riverLabel,
    roads,
    ridges: ridges.trim(),
    peaks,
    pines,
    oaks,
    places,
    roadDeg,
  };
}
