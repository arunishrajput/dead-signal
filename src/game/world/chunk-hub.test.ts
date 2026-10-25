import type { TerrainChunkData } from '@engine/procgen';
import { describe, expect, it } from 'vitest';
import { createChunkHub } from './chunk-hub';

const chunk = (cx: number, cz: number, lod = 0) =>
  ({ cx, cz, lod, scatter: null }) as unknown as TerrainChunkData;

describe('createChunkHub', () => {
  it('tells listeners about applies and unloads, and late listeners about shown chunks', () => {
    const hub = createChunkHub();
    const seen: string[] = [];
    hub.apply(chunk(1, 2));
    hub.apply(chunk(3, 4));
    const off = hub.subscribe({
      apply: (d) => seen.push(`apply ${d.cx},${d.cz}/${d.lod}`),
      unload: (cx, cz) => seen.push(`unload ${cx},${cz}`),
    });
    hub.apply(chunk(1, 2, 1));
    hub.unload(3, 4);
    hub.unload(3, 4); // not shown any more: nothing
    expect(seen).toEqual(['apply 1,2/0', 'apply 3,4/0', 'apply 1,2/1', 'unload 3,4']);
    expect(hub.size).toBe(1);
    off();
    hub.apply(chunk(5, 5));
    expect(seen.length).toBe(4);
  });

  it("carries a chunk's scatter forward to builds that come without it", () => {
    const hub = createChunkHub();
    const scatter = [{ id: 'oak', data: new Float32Array(8) }];
    hub.apply({ ...chunk(2, 2), scatter } as unknown as TerrainChunkData);
    const seen: unknown[] = [];
    hub.subscribe({ apply: (d) => seen.push(d.scatter), unload: () => {} });
    hub.apply({ ...chunk(2, 2, 1), scatter: null } as unknown as TerrainChunkData);
    expect(seen).toEqual([scatter, scatter]);
  });

  it('clears every shown chunk', () => {
    const hub = createChunkHub();
    const unloads: string[] = [];
    hub.subscribe({ apply: () => {}, unload: (cx, cz) => unloads.push(`${cx},${cz}`) });
    hub.apply(chunk(0, 0));
    hub.apply(chunk(0, 1));
    hub.clear();
    expect(unloads.sort()).toEqual(['0,0', '0,1']);
    expect(hub.size).toBe(0);
  });
});
