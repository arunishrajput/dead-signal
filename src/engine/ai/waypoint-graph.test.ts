import { describe, expect, it } from 'vitest';
import type { WaypointGraph } from './waypoint-graph';
import { createWaypointGraph, routeLengthM, travel } from './waypoint-graph';

const ids = (graph: WaypointGraph, route: Int32Array, count: number): string[] =>
  Array.from(route.subarray(0, count), (i) => graph.node(i).id);

/** Two routes from S to E: over the hill (U) or along the river (D). */
const diamond = (riverZ: number) => {
  const graph = createWaypointGraph();
  const s = graph.addNode('poi:shrine', 0, 0);
  const u = graph.addNode('road:hill', 5, 5);
  const d = graph.addNode('road:river', 5, riverZ);
  const e = graph.addNode('poi:baoli', 10, 0);
  graph.addEdge(s, u);
  graph.addEdge(u, e);
  graph.addEdge(s, d);
  graph.addEdge(d, e);
  return { graph, s, u, d, e };
};

/** Plain Dijkstra over an adjacency matrix: the reference for A*'s costs. */
const dijkstraCost = (graph: WaypointGraph, edges: [number, number][], a: number, b: number) => {
  const n = graph.size;
  const len = (i: number, j: number) =>
    Math.hypot(graph.node(i).x - graph.node(j).x, graph.node(i).z - graph.node(j).z);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [i, j] of edges) {
    adj[i]?.push(j);
    adj[j]?.push(i);
  }
  const dist = new Array<number>(n).fill(Number.POSITIVE_INFINITY);
  const done = new Array<boolean>(n).fill(false);
  dist[a] = 0;
  for (;;) {
    let cur = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && (cur < 0 || (dist[i] as number) < (dist[cur] as number))) cur = i;
    }
    if (cur < 0 || dist[cur] === Number.POSITIVE_INFINITY) break;
    done[cur] = true;
    for (const nb of adj[cur] ?? []) {
      dist[nb] = Math.min(dist[nb] as number, (dist[cur] as number) + len(cur, nb));
    }
  }
  return dist[b] as number;
};

describe('waypoint graph: route', () => {
  it('finds the shorter of two routes', () => {
    const out = new Int32Array(8);
    const low = diamond(-1); // the river route is shorter (10.2 m vs 14.1 m)
    const n1 = low.graph.route(low.s, low.e, out);
    expect(ids(low.graph, out, n1)).toEqual(['poi:shrine', 'road:river', 'poi:baoli']);
    expect(routeLengthM(low.graph, out, n1)).toBeCloseTo(2 * Math.hypot(5, 1), 9);

    const high = diamond(-8); // the river bends far south: over the hill is shorter
    const n2 = high.graph.route(high.s, high.e, out);
    expect(ids(high.graph, out, n2)).toEqual(['poi:shrine', 'road:hill', 'poi:baoli']);
    // And back the other way.
    const n3 = high.graph.route(high.e, high.s, out);
    expect(ids(high.graph, out, n3)).toEqual(['poi:baoli', 'road:hill', 'poi:shrine']);
  });

  it('matches Dijkstra on random graphs, reusing its buffers', () => {
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let trial = 0; trial < 5; trial++) {
      const graph = createWaypointGraph();
      const n = 40;
      for (let i = 0; i < n; i++) graph.addNode(`n${i}`, rand() * 500, rand() * 500);
      const edges: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = graph.node(i);
          const b = graph.node(j);
          if (Math.hypot(a.x - b.x, a.z - b.z) < 140 && rand() < 0.6) {
            graph.addEdge(i, j);
            edges.push([i, j]);
          }
        }
      }
      const out = new Int32Array(n);
      for (let k = 0; k < 60; k++) {
        const a = Math.floor(rand() * n);
        const b = Math.floor(rand() * n);
        const count = graph.route(a, b, out);
        const expected = dijkstraCost(graph, edges, a, b);
        if (expected === Number.POSITIVE_INFINITY) {
          expect(count).toBe(0);
        } else {
          expect(count).toBeGreaterThan(0);
          expect(out[0]).toBe(a);
          expect(out[count - 1]).toBe(b);
          expect(routeLengthM(graph, out, count)).toBeCloseTo(expected, 6);
        }
      }
    }
  });

  it('returns 0 when there is no route', () => {
    const graph = createWaypointGraph();
    const a = graph.addNode('a', 0, 0);
    const b = graph.addNode('b', 10, 0);
    const c = graph.addNode('c', 20, 0);
    const d = graph.addNode('d', 30, 0);
    graph.addEdge(a, b);
    graph.addEdge(c, d);
    const out = new Int32Array(4);
    expect(graph.route(a, d, out)).toBe(0);
    expect(graph.route(a, 99, out)).toBe(0);
    expect(graph.route(-1, a, out)).toBe(0);
    // A later search still works (the heap was left empty).
    expect(graph.route(c, d, out)).toBe(2);
  });

  it('respects one-way edges', () => {
    const graph = createWaypointGraph();
    const a = graph.addNode('a', 0, 0);
    const b = graph.addNode('b', 10, 0);
    graph.addEdge(a, b, false);
    const out = new Int32Array(2);
    expect(graph.route(a, b, out)).toBe(2);
    expect(graph.route(b, a, out)).toBe(0);
  });

  it('routes a node to itself as a single node', () => {
    const { graph, s } = diamond(-1);
    const out = new Int32Array(4);
    expect(graph.route(s, s, out)).toBe(1);
    expect(out[0]).toBe(s);
  });

  it('gives the same answer on repeated calls and after the graph grows', () => {
    const { graph, s, e } = diamond(-1);
    const out = new Int32Array(64);
    for (let i = 0; i < 1000; i++) expect(graph.route(s, e, out)).toBe(3);
    // A shortcut added later (the buffers grow once) wins.
    let prev = s;
    for (let i = 0; i < 30; i++) {
      const next = graph.addNode(`bridge-${i}`, (i + 1) / 3.1, 0);
      graph.addEdge(prev, next);
      prev = next;
    }
    graph.addEdge(prev, e);
    const count = graph.route(s, e, out);
    expect(count).toBe(32);
    expect(routeLengthM(graph, out, count)).toBeCloseTo(10, 9);
  });

  it("throws when `out` can't hold the route", () => {
    const { graph, s, e } = diamond(-1);
    expect(() => graph.route(s, e, new Int32Array(2))).toThrow(RangeError);
  });

  it('rejects duplicate ids and bad edges', () => {
    const graph = createWaypointGraph();
    const a = graph.addNode('a', 0, 0);
    expect(() => graph.addNode('a', 1, 1)).toThrow(/duplicate/);
    expect(() => graph.addEdge(a, 5)).toThrow(/missing node/);
    expect(() => graph.addEdge(a, a)).toThrow(/self-edge/);
    expect(graph.indexOf('a')).toBe(a);
    expect(graph.indexOf('zz')).toBe(-1);
    expect(() => graph.node(3)).toThrow(RangeError);
  });
});

describe('waypoint graph: nearest', () => {
  it('finds the closest node, or −1 when empty', () => {
    const graph = createWaypointGraph();
    expect(graph.nearest(0, 0)).toBe(-1);
    const { graph: g, s, u, d, e } = diamond(-1);
    expect(g.nearest(-3, 1)).toBe(s);
    expect(g.nearest(5, 4)).toBe(u);
    expect(g.nearest(4.9, -0.8)).toBe(d);
    expect(g.nearest(100, 0)).toBe(e);
  });
});

describe('waypoint graph: travel', () => {
  // 0,0 → 10,0 → 10,-20 (30 m).
  const graph = createWaypointGraph();
  const a = graph.addNode('a', 0, 0);
  const b = graph.addNode('b', 10, 0);
  const c = graph.addNode('c', 10, -20);
  graph.addEdge(a, b);
  graph.addEdge(b, c);
  const route = new Int32Array(3);
  const count = graph.route(a, c, route);

  it('interpolates along the segments', () => {
    const out = { x: Number.NaN, z: Number.NaN };
    expect(travel(graph, route, count, 0, out).done).toBe(false);
    expect(out).toEqual({ x: 0, z: 0 });
    expect(travel(graph, route, count, 4, out).done).toBe(false);
    expect(out).toEqual({ x: 4, z: 0 });
    expect(travel(graph, route, count, 10, out).done).toBe(false);
    expect(out).toEqual({ x: 10, z: 0 });
    expect(travel(graph, route, count, 15, out).done).toBe(false);
    expect(out).toEqual({ x: 10, z: -5 });
    expect(travel(graph, route, count, -3, out).done).toBe(false);
    expect(out).toEqual({ x: 0, z: 0 });
  });

  it('reports done at and past the end, at the last node', () => {
    const out = { x: 0, z: 0 };
    expect(travel(graph, route, count, 30, out).done).toBe(true);
    expect(out).toEqual({ x: 10, z: -20 });
    expect(travel(graph, route, count, 99, out).done).toBe(true);
    expect(out).toEqual({ x: 10, z: -20 });
  });

  it('moves at a steady speed when the caller advances progress by speed × dt', () => {
    const out = { x: 0, z: 0 };
    const speedMps = 1.4;
    let progressM = 0;
    let steps = 0;
    let prev = { x: 0, z: 0 };
    let maxStepM = 0;
    while (!travel(graph, route, count, progressM, out).done) {
      maxStepM = Math.max(maxStepM, Math.hypot(out.x - prev.x, out.z - prev.z));
      prev = { ...out };
      progressM += speedMps * 0.1;
      steps++;
    }
    expect(steps).toBe(Math.ceil(30 / (speedMps * 0.1)));
    expect(maxStepM).toBeLessThanOrEqual(speedMps * 0.1 + 1e-9);
  });

  it('handles empty and single-node routes', () => {
    const out = { x: 7, z: 7 };
    expect(travel(graph, route, 0, 5, out).done).toBe(true);
    expect(out).toEqual({ x: 7, z: 7 });
    const one = new Int32Array([b]);
    expect(travel(graph, one, 1, 0, out).done).toBe(true);
    expect(out).toEqual({ x: 10, z: 0 });
  });

  it('returns shared result objects (no allocation per call)', () => {
    const out = { x: 0, z: 0 };
    expect(travel(graph, route, count, 1, out)).toBe(travel(graph, route, count, 2, out));
    expect(travel(graph, route, count, 30, out)).toBe(travel(graph, route, count, 40, out));
  });
});
