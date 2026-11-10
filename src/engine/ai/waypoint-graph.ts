/**
 * A coarse waypoint graph for *far* creatures (ARCHITECTURE §15 AI LOD, P13.6): 60–250 m from the
 * player a creature has no body and no navmesh; it moves abstractly along this graph, built by the
 * game from roads, paths and POIs. Edges cost their length; `route` is A* with the straight-line
 * heuristic (admissible, so routes are shortest), and `travel` turns metres along a route into a
 * position. Allocation-free once built: `route` reuses buffers sized to the graph (they grow, once,
 * on the first route after nodes were added) and `travel` returns shared result objects.
 */

export type WaypointNode = { readonly id: string; readonly x: number; readonly z: number };

export type WaypointGraph = {
  /** Adds a node, returns its index. Throws on a duplicate id. */
  addNode(id: string, x: number, z: number): number;
  /** Cost = length. Bidirectional by default; a repeated edge is ignored. Throws on a bad index or a self-edge. */
  addEdge(a: number, b: number, bidirectional?: boolean): void;
  /** The node closest to (x, z); −1 if empty. A linear scan (the graph is coarse). */
  nearest(x: number, z: number): number;
  /**
   * A* from node a to b into `out` (node indices, a first), returns count (0 = no route, or a bad
   * index). Reuses internal buffers. `out` must hold the route (`size` entries always suffice);
   * throws if it doesn't.
   */
  route(a: number, b: number, out: Int32Array): number;
  readonly size: number;
  node(i: number): WaypointNode;
  /** A node's index by id; −1 if unknown. */
  indexOf(id: string): number;
};

const DONE: { readonly done: boolean } = Object.freeze({ done: true });
const NOT_DONE: { readonly done: boolean } = Object.freeze({ done: false });

export function createWaypointGraph(): WaypointGraph {
  const nodes: WaypointNode[] = [];
  const xs: number[] = [];
  const zs: number[] = [];
  const byId = new Map<string, number>();
  // Adjacency: per node, the neighbours it has an edge to and the edge costs.
  const adjTo: number[][] = [];
  const adjCost: number[][] = [];

  // A* buffers, sized to the node count (grown in `ensureBuffers`).
  let capacity = 0;
  let g = new Float64Array(0); // best known cost from the start
  let f = new Float64Array(0); // g + heuristic
  let cameFrom = new Int32Array(0);
  let seenStamp = new Uint32Array(0); // == stamp: g/cameFrom valid this search
  let closedStamp = new Uint32Array(0); // == stamp: settled this search
  let heap = new Int32Array(0); // a binary min-heap of node indices by f
  let heapPos = new Int32Array(0); // node → its heap slot (−1: not in the heap)
  let heapSize = 0;
  let stamp = 0;

  const ensureBuffers = (): void => {
    const n = nodes.length;
    if (n <= capacity) return;
    capacity = Math.max(n, capacity * 2, 16);
    g = new Float64Array(capacity);
    f = new Float64Array(capacity);
    cameFrom = new Int32Array(capacity);
    seenStamp = new Uint32Array(capacity);
    closedStamp = new Uint32Array(capacity);
    heap = new Int32Array(capacity);
    heapPos = new Int32Array(capacity).fill(-1);
    stamp = 0;
  };

  const valid = (i: number): boolean => Number.isInteger(i) && i >= 0 && i < nodes.length;
  // Reads below index within the node count by construction; the casts drop
  // `noUncheckedIndexedAccess`'s undefined.
  const fOf = (slot: number): number => f[heap[slot] as number] as number;

  const swap = (i: number, j: number): void => {
    const a = heap[i] as number;
    const b = heap[j] as number;
    heap[i] = b;
    heap[j] = a;
    heapPos[b] = i;
    heapPos[a] = j;
  };
  const siftUp = (slot: number): void => {
    let i = slot;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (fOf(up) <= fOf(i)) return;
      swap(i, up);
      i = up;
    }
  };
  const siftDown = (slot: number): void => {
    let i = slot;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let best = i;
      if (l < heapSize && fOf(l) < fOf(best)) best = l;
      if (r < heapSize && fOf(r) < fOf(best)) best = r;
      if (best === i) return;
      swap(i, best);
      i = best;
    }
  };
  const push = (node: number): void => {
    heap[heapSize] = node;
    heapPos[node] = heapSize;
    heapSize++;
    siftUp(heapSize - 1);
  };
  const pop = (): number => {
    const top = heap[0] as number;
    heapSize--;
    heapPos[top] = -1;
    if (heapSize > 0) {
      const last = heap[heapSize] as number;
      heap[0] = last;
      heapPos[last] = 0;
      siftDown(0);
    }
    return top;
  };

  const heuristic = (i: number, goal: number): number => {
    const dx = (xs[i] as number) - (xs[goal] as number);
    const dz = (zs[i] as number) - (zs[goal] as number);
    return Math.sqrt(dx * dx + dz * dz);
  };

  return {
    get size() {
      return nodes.length;
    },
    addNode(id, x, z) {
      if (byId.has(id)) throw new Error(`waypoint graph: duplicate node '${id}'`);
      const i = nodes.length;
      nodes.push(Object.freeze({ id, x, z }));
      xs.push(x);
      zs.push(z);
      adjTo.push([]);
      adjCost.push([]);
      byId.set(id, i);
      return i;
    },
    addEdge(a, b, bidirectional = true) {
      if (!valid(a) || !valid(b)) {
        throw new Error(`waypoint graph: edge ${a} → ${b} names a missing node`);
      }
      if (a === b) throw new Error(`waypoint graph: self-edge on node ${a}`);
      const cost = heuristic(a, b);
      const link = (from: number, to: number): void => {
        const list = adjTo[from] as number[];
        if (list.includes(to)) return;
        list.push(to);
        (adjCost[from] as number[]).push(cost);
      };
      link(a, b);
      if (bidirectional) link(b, a);
    },
    nearest(x, z) {
      let best = -1;
      let bestD2 = Number.POSITIVE_INFINITY;
      for (let i = 0; i < nodes.length; i++) {
        const dx = (xs[i] as number) - x;
        const dz = (zs[i] as number) - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      return best;
    },
    route(a, b, out) {
      if (!valid(a) || !valid(b)) return 0;
      ensureBuffers();
      // A new stamp invalidates last search's g/cameFrom/closed without clearing the arrays.
      stamp = (stamp + 1) >>> 0;
      if (stamp === 0) {
        seenStamp.fill(0);
        closedStamp.fill(0);
        stamp = 1;
      }
      heapSize = 0;
      g[a] = 0;
      f[a] = heuristic(a, b);
      cameFrom[a] = -1;
      seenStamp[a] = stamp;
      push(a);
      let found = false;
      while (heapSize > 0) {
        const cur = pop();
        if (cur === b) {
          found = true;
          break;
        }
        closedStamp[cur] = stamp;
        const to = adjTo[cur] as number[];
        const cost = adjCost[cur] as number[];
        const gCur = g[cur] as number;
        for (let k = 0; k < to.length; k++) {
          const nb = to[k] as number;
          if (closedStamp[nb] === stamp) continue;
          const tentative = gCur + (cost[k] as number);
          if (seenStamp[nb] === stamp && tentative >= (g[nb] as number)) continue;
          g[nb] = tentative;
          f[nb] = tentative + heuristic(nb, b);
          cameFrom[nb] = cur;
          if (seenStamp[nb] === stamp && (heapPos[nb] as number) >= 0) {
            siftUp(heapPos[nb] as number);
          } else {
            seenStamp[nb] = stamp;
            push(nb);
          }
        }
      }
      // Leave the heap empty for the next search (positions back to −1).
      while (heapSize > 0) pop();
      if (!found) return 0;

      let count = 0;
      for (let i = b; i >= 0; i = cameFrom[i] as number) count++;
      if (count > out.length) {
        throw new RangeError(`waypoint graph: a route of ${count} nodes doesn't fit ${out.length}`);
      }
      let slot = count - 1;
      for (let i = b; i >= 0; i = cameFrom[i] as number) out[slot--] = i;
      return count;
    },
    node(i) {
      const n = nodes[i];
      if (n === undefined) throw new RangeError(`waypoint graph: no node ${i}`);
      return n;
    },
    indexOf(id) {
      return byId.get(id) ?? -1;
    },
  };
}

/** The length of a route (the first `count` indices of `route`), m. */
export function routeLengthM(graph: WaypointGraph, route: Int32Array, count: number): number {
  let sum = 0;
  for (let i = 1; i < count; i++) {
    const a = graph.node(route[i - 1] as number);
    const b = graph.node(route[i] as number);
    sum += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return sum;
}

/**
 * Abstract travel along a route at `speedMps`: the caller advances `progressM` (metres along the
 * route) and this writes the position there to `out`. `done` once `progressM` reaches the route's
 * length (`out` is then the last node). An empty route is done at once and leaves `out` alone.
 */
export function travel(
  graph: WaypointGraph,
  route: Int32Array,
  count: number,
  progressM: number,
  out: { x: number; z: number },
): { readonly done: boolean } {
  if (count <= 0) return DONE;
  let remaining = Math.max(progressM, 0);
  let a = graph.node(route[0] as number);
  for (let i = 1; i < count; i++) {
    const b = graph.node(route[i] as number);
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (remaining < seg) {
      const t = remaining / seg;
      out.x = a.x + (b.x - a.x) * t;
      out.z = a.z + (b.z - a.z) * t;
      return NOT_DONE;
    }
    remaining -= seg;
    a = b;
  }
  out.x = a.x;
  out.z = a.z;
  return DONE;
}
