import { describe, expect, it } from 'vitest';
import type { NavLineColors } from './debug-lines';
import { createLineBuffer, writeNavLines } from './debug-lines';
import { createNavWorld } from './nav-world';
import { soup, TEST_CONFIG } from './test-geometry';
import { generateNavTile } from './tile-gen';

const COLORS: NavLineColors = {
  edge: [0, 0, 1],
  border: [1, 0, 0],
  link: [1, 1, 0],
  path: [0, 1, 0],
};

function world() {
  const s = soup();
  s.quad(-2, -2, 66, 66, 0);
  s.box(20, 1, 30, 2, 1, 3);
  const w = createNavWorld({
    originX: TEST_CONFIG.originX,
    originZ: TEST_CONFIG.originZ,
    tileSizeM: 64,
    searchM: 2,
    searchHeightM: 3,
    maxPathPoints: 64,
  });
  w.setTile(16, 16, generateNavTile(s.done(), 16, 16, TEST_CONFIG));
  return w;
}

describe('writeNavLines', () => {
  it('draws each polygon edge once (inner edges shared), border edges in their colour', () => {
    const w = world();
    const out = createLineBuffer(8);
    const count = writeNavLines(out, w.mesh, 32, 32, 10, 0.1, COLORS, null);
    let edges = 0;
    let inner = 0;
    for (const id in w.mesh.tiles) {
      for (const poly of w.mesh.tiles[id]?.polys ?? []) {
        edges += poly.vertices.length;
        for (const n of poly.neis) if (n !== 0 && n < 0x8000) inner++;
      }
    }
    // Every edge but the second sight of each inner one, as two vertices.
    expect(count).toBe((edges - inner / 2) * 2);
    expect(out.generation).toBeGreaterThan(0);
    // Lifted 0.1 m off the polygons (which sit on the voxels' tops, within a cell of the ground).
    expect(out.positions[1]).toBeGreaterThanOrEqual(0.1);
    expect(out.positions[1]).toBeLessThan(0.1 + 2 * TEST_CONFIG.cellHeightM + 1e-6);
    // Some red: the border round the box and the tile.
    let red = 0;
    for (let i = 0; i < count; i++)
      if (out.colors[i * 3] === 1 && out.colors[i * 3 + 1] === 0) red++;
    expect(red).toBeGreaterThan(0);
  });

  it('skips tiles out of the radius, and adds links and the path', () => {
    const w = world();
    const out = createLineBuffer();
    expect(writeNavLines(out, w.mesh, 500, 500, 10, 0.1, COLORS, null)).toBe(0);
    w.addLink('door:a', { start: { x: 5, y: 0, z: 5 }, end: { x: 6, y: 0, z: 5 }, radiusM: 0.5 });
    const path = [
      { x: 1, y: 0, z: 1, link: null },
      { x: 2, y: 0, z: 1, link: null },
      { x: 3, y: 0, z: 2, link: null },
    ];
    expect(writeNavLines(out, w.mesh, 500, 500, 10, 0.1, COLORS, path)).toBe(2 + 4);
    // The link's segment, then the path's two.
    expect(Array.from(out.colors.slice(0, 3))).toEqual([1, 1, 0]);
    expect(Array.from(out.colors.slice(6, 9))).toEqual([0, 1, 0]);
  });
});
