import type { WorldLayout } from '@content/schemas/world.schema';
import type { WaypointGraph } from '@engine/ai/waypoint-graph';
import { createWaypointGraph } from '@engine/ai/waypoint-graph';

/** A road's end within this of another road (its points or a segment between them) meets it, m. */
const JUNCTION_M = 25;

/** Distance from (px, pz) to the segment a–b on the ground. */
function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * The coarse waypoint graph Far creatures travel (ARCHITECTURE §15, P13.6): every road's control
 * points in order; junctions where a road's end comes within `JUNCTION_M` of another road (its
 * nearest segment); each POI joined to its nearest road point and, as a hub, to every road end on
 * its pad (+ `JUNCTION_M`). Built once per open world.
 */
export function buildRoadGraph(layout: Pick<WorldLayout, 'roads' | 'pois'>): WaypointGraph {
  const g = createWaypointGraph();
  const roadNodes: { road: number; index: number; x: number; z: number }[] = [];
  layout.roads.forEach((road, r) => {
    let prev = -1;
    road.points.forEach((p, i) => {
      const n = g.addNode(`${road.id}#${i}`, p[0], p[1]);
      roadNodes.push({ road: r, index: n, x: p[0], z: p[1] });
      if (prev >= 0) g.addEdge(prev, n);
      prev = n;
    });
  });
  // Junctions: each road's ends join the nearest segment of any other road within reach (both of
  // its points: roads meet mid-segment more often than at control points).
  const ends = roadNodes.filter((n, i) => {
    const prev = roadNodes[i - 1];
    const next = roadNodes[i + 1];
    return prev?.road !== n.road || next?.road !== n.road;
  });
  for (const end of ends) {
    let best: { a: number; b: number; d: number } | null = null;
    for (let i = 0; i + 1 < roadNodes.length; i++) {
      const a = roadNodes[i];
      const b = roadNodes[i + 1];
      if (!a || !b || a.road !== b.road || a.road === end.road) continue;
      const d = segmentDistance(end.x, end.z, a.x, a.z, b.x, b.z);
      if (d <= JUNCTION_M && (!best || d < best.d)) best = { a: a.index, b: b.index, d };
    }
    if (best) {
      g.addEdge(end.index, best.a);
      g.addEdge(end.index, best.b);
    }
  }
  for (const poi of layout.pois) {
    const [x, z] = poi.position;
    const node = g.addNode(poi.id, x, z);
    // A POI's pad is a hub: town roads start at the edge of the square rather than meeting.
    const hubM = (poi.pad?.radiusM ?? 0) + JUNCTION_M;
    for (const end of ends) {
      if (Math.hypot(end.x - x, end.z - z) <= hubM) g.addEdge(node, end.index);
    }
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (const n of roadNodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        best = n.index;
      }
    }
    if (best >= 0) g.addEdge(node, best);
  }
  return g;
}
