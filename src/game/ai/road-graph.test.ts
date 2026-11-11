import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { buildRoadGraph } from './road-graph';

describe('the road graph for Far creatures', () => {
  it('links every POI of the open world to every other along the roads', () => {
    const g = buildRoadGraph(KALAGHAT);
    const out = new Int32Array(g.size);
    const pois = KALAGHAT.pois.map((p) => g.indexOf(p.id));
    expect(pois.every((i) => i >= 0)).toBe(true);
    const from = pois[0] as number;
    for (const to of pois.slice(1)) expect(g.route(from, to, out)).toBeGreaterThan(1);
  });

  it('makes a pad a hub for the roads that start at its edge', () => {
    const g = buildRoadGraph({
      roads: [
        {
          id: 'road:west',
          points: [
            [-300, 0],
            [-60, 0],
          ],
        },
        {
          id: 'road:east',
          points: [
            [60, 0],
            [300, 0],
          ],
        },
      ] as never,
      pois: [{ id: 'poi:square', position: [0, 0], pad: { radiusM: 50 } }] as never,
    });
    const out = new Int32Array(g.size);
    expect(g.route(g.indexOf('road:west#0'), g.indexOf('road:east#1'), out)).toBe(5);
  });

  it('joins roads that meet and follows their points in order', () => {
    const g = buildRoadGraph({
      roads: [
        {
          id: 'road:a',
          points: [
            [0, 0],
            [50, 0],
            [100, 0],
          ],
        },
        {
          id: 'road:b',
          points: [
            [100, 10],
            [100, 80],
          ],
        },
      ] as never,
      pois: [{ id: 'poi:x', position: [100, 90] }] as never,
    });
    const out = new Int32Array(g.size);
    const n = g.route(g.indexOf('road:a#0'), g.indexOf('poi:x'), out);
    const ids = Array.from(out.subarray(0, n), (i) => g.node(i).id);
    // Road b's end meets road a mid-segment (a#1–a#2), so the route cuts across at a#1.
    expect(ids).toEqual(['road:a#0', 'road:a#1', 'road:b#0', 'road:b#1', 'poi:x']);
  });
});
