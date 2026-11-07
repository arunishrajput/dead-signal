import { GRASS_TUNING } from '@content/tuning/grass';
import { QUALITY_PRESETS, QUALITY_TIERS } from '@engine/render/quality';
import { describe, expect, it } from 'vitest';
import type { PatchSlot } from './grass-plan';
import {
  BLADE_STRIDE,
  bakeBlades,
  bladePattern,
  bladeShape,
  bladesPerSide,
  fieldSizeFor,
  keepAt,
  levelPattern,
  planPatches,
  ringFor,
  widenFor,
} from './grass-plan';

describe('bladePattern', () => {
  const perSide = 32;
  const patchM = 16;
  const pattern = bladePattern(perSide, patchM, 7);
  const count = perSide * perSide;
  const cell = patchM / perSide;

  it('places one blade per grid cell inside the patch, sorted by rank', () => {
    expect(pattern).toHaveLength(count * BLADE_STRIDE);
    const cells = new Set<number>();
    for (let k = 0; k < count; k++) {
      const x = pattern[k * BLADE_STRIDE] ?? -1;
      const z = pattern[k * BLADE_STRIDE + 1] ?? -1;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(patchM);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThan(patchM);
      cells.add(Math.floor(z / cell) * perSide + Math.floor(x / cell));
      expect(pattern[k * BLADE_STRIDE + 2]).toBeCloseTo((k + 0.5) / count, 6);
      if (k > 0) {
        expect(pattern[k * BLADE_STRIDE + 2]).toBeGreaterThan(
          pattern[(k - 1) * BLADE_STRIDE + 2] ?? 1,
        );
      }
    }
    expect(cells.size).toBe(count);
  });

  it('spreads every prefix evenly: the first quarter is every other cell both ways', () => {
    for (let k = 0; k < count / 4; k++) {
      const i = Math.floor((pattern[k * BLADE_STRIDE] ?? 0) / cell);
      const j = Math.floor((pattern[k * BLADE_STRIDE + 1] ?? 0) / cell);
      expect(i % 2).toBe(0);
      expect(j % 2).toBe(0);
    }
    // The first half is a checkerboard.
    for (let k = 0; k < count / 2; k++) {
      const i = Math.floor((pattern[k * BLADE_STRIDE] ?? 0) / cell);
      const j = Math.floor((pattern[k * BLADE_STRIDE + 1] ?? 0) / cell);
      expect((i + j) % 2).toBe(0);
    }
    // A sixteenth still has a blade in every 4 × 4-cell block.
    const blocks = new Set<number>();
    for (let k = 0; k < count / 16; k++) {
      const i = Math.floor((pattern[k * BLADE_STRIDE] ?? 0) / (cell * 4));
      const j = Math.floor((pattern[k * BLADE_STRIDE + 1] ?? 0) / (cell * 4));
      blocks.add(j * 8 + i);
    }
    expect(blocks.size).toBe(64);
  });

  it('is deterministic per seed', () => {
    expect(bladePattern(perSide, patchM, 7)).toEqual(pattern);
    expect(bladePattern(perSide, patchM, 8)).not.toEqual(pattern);
  });

  it('sizes the grid from the tuning', () => {
    expect(bladesPerSide(16, 64)).toBe(128);
    expect(bladesPerSide(GRASS_TUNING.patch.cellM, GRASS_TUNING.bladesPerM2)).toBeGreaterThan(32);
  });
});

describe('thinning', () => {
  const thinning = { fullM: 8, falloff: 1.5, min: 0.05, maxWiden: 3 };

  it('keeps every blade near, then falls with distance to a floor', () => {
    expect(keepAt(0, thinning)).toBe(1);
    expect(keepAt(8, thinning)).toBe(1);
    expect(keepAt(32, thinning)).toBeCloseTo(0.125, 6);
    expect(keepAt(1000, thinning)).toBe(0.05);
    expect(keepAt(20, thinning)).toBeLessThan(keepAt(19, thinning));
  });

  it('widens kept blades by 1/√keep, capped', () => {
    expect(widenFor(1, 3)).toBe(1);
    expect(widenFor(0.25, 3)).toBeCloseTo(2, 6);
    expect(widenFor(0.01, 3)).toBe(3);
  });
});

describe('levelPattern', () => {
  const cell = bladePattern(8, 8, 3);
  const n = cell.length / BLADE_STRIDE;

  it('holds every cell of the patch, packed with its random value', () => {
    const level1 = levelPattern(cell, 1);
    expect(level1).toHaveLength(cell.length * 4);
    const perCell = new Map<number, number>();
    for (let k = 0; k < n * 4; k++) {
      const w = level1[k * BLADE_STRIDE + 3] ?? 0;
      const q = Math.floor(w);
      // q = qx + 4 qz for a 2 × 2 patch.
      expect([0, 1, 4, 5]).toContain(q);
      perCell.set(q, (perCell.get(q) ?? 0) + 1);
      expect(w - q).toBeCloseTo(cell[(k >> 2) * BLADE_STRIDE + 3] ?? -1, 5);
    }
    expect([...perCell.values()]).toEqual([n, n, n, n]);
  });

  it('a prefix is the same prefix of every cell: a patch and its children draw alike', () => {
    const level2 = levelPattern(cell, 2);
    // 16 cells: the first 16 k blades are the first k of each cell.
    for (const k of [1, 5, 17, n]) {
      const counts = new Map<number, number>();
      for (let i = 0; i < 16 * k; i++) {
        const q = Math.floor(level2[i * BLADE_STRIDE + 3] ?? 0);
        counts.set(q, (counts.get(q) ?? 0) + 1);
        // Same blade as the cell's own k-th.
        expect(level2[i * BLADE_STRIDE + 2]).toBe(cell[(i >> 4) * BLADE_STRIDE + 2]);
      }
      expect([...counts.values()].every((c) => c === k)).toBe(true);
      expect(counts.size).toBe(16);
    }
  });

  it('refuses patches the packing cannot index', () => {
    expect(() => levelPattern(cell, 3)).toThrow();
  });
});

describe('planPatches', () => {
  const patch = { cellM: 8, splitM: [16, 32] };

  it('covers the circle once, small patches near and large ones far', () => {
    const out: PatchSlot[] = [];
    const n = planPatches(3, 5, 60, patch, out);
    const slots = out.slice(0, n);
    // No two patches overlap: mark every 8 m cell each covers.
    const covered = new Set<string>();
    for (const s of slots) {
      const side = 2 ** s.level;
      for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) {
          const k = `${s.ix * side + i},${s.iz * side + j}`;
          expect(covered.has(k)).toBe(false);
          covered.add(k);
        }
      }
    }
    // Every cell within the radius is covered.
    for (let iz = -9; iz <= 9; iz++) {
      for (let ix = -9; ix <= 9; ix++) {
        const dx = Math.max(ix * 8 - 3, 0, 3 - (ix + 1) * 8);
        const dz = Math.max(iz * 8 - 5, 0, 5 - (iz + 1) * 8);
        if (Math.hypot(dx, dz) < 60) expect(covered.has(`${ix},${iz}`)).toBe(true);
      }
    }
    for (const s of slots) {
      expect(s.nearestM).toBeLessThan(60);
      // Splitting stops at the thresholds: a level-L patch is never nearer than splitM[L − 1].
      if (s.level > 0) expect(s.nearestM).toBeGreaterThanOrEqual(patch.splitM[s.level - 1] ?? 0);
    }
    expect(slots.filter((s) => s.level === 0).length).toBeGreaterThan(8);
    expect(slots.some((s) => s.level === 2)).toBe(true);
  });

  it('draws a small ring in larger patches, covering it the same', () => {
    const tiered = { cellM: 8, splitM: [0, 16], wide: { fromM: 24, splitM: [16, 32] } };
    const small: PatchSlot[] = [];
    const n = planPatches(3, 5, 16, tiered, small);
    const before: PatchSlot[] = [];
    expect(n).toBeLessThan(planPatches(3, 5, 16, patch, before) / 2);
    const covered = new Set<string>();
    for (const s of small.slice(0, n)) {
      const side = 2 ** s.level;
      for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) covered.add(`${s.ix * side + i},${s.iz * side + j}`);
      }
      // What the levels bake for: a patch is never nearer than the tuning's `splitM` allows.
      if (s.level > 0) expect(s.nearestM).toBeGreaterThanOrEqual(tiered.splitM[s.level - 1] ?? 0);
    }
    for (const s of before.slice(0, planPatches(3, 5, 16, patch, before))) {
      expect(covered.has(`${s.ix},${s.iz}`)).toBe(true);
    }
    // From `wide.fromM` the ring plans as before.
    const wide: PatchSlot[] = [];
    const m = planPatches(3, 5, 24, tiered, wide);
    const plain: PatchSlot[] = [];
    expect(m).toBe(planPatches(3, 5, 24, patch, plain));
    expect(wide.slice(0, m)).toEqual(plain.slice(0, m));
  });

  it('reuses its slot objects', () => {
    const out: PatchSlot[] = [];
    const first = planPatches(0, 0, 50, patch, out);
    const slot = out[0];
    const n = planPatches(100, 100, 10, patch, out);
    expect(n).toBeLessThan(first);
    expect(out[0]).toBe(slot);
    expect(out.slice(0, n).every((p) => p.nearestM < 10 && p.level === 0)).toBe(true);
  });
});

describe('bladeShape', () => {
  it('stacks quads under a tip, tapering from ±½ at the root', () => {
    const near = bladeShape(3);
    expect(near.positions).toHaveLength(7 * 3);
    expect(near.indices).toHaveLength(5 * 3);
    expect([...near.positions.slice(0, 6)]).toEqual([-0.5, 0, 0, 0.5, 0, 0]);
    expect([...near.positions.slice(18)]).toEqual([0, 1, 0]);
    // Each row is narrower than the one below.
    expect(near.positions[6]).toBeGreaterThan(-0.5);
    expect(near.positions[12]).toBeGreaterThan(near.positions[6] ?? 0);
    for (const i of near.indices) expect(i).toBeLessThan(7);
  });

  it('a far blade is one triangle', () => {
    const far = bladeShape(1);
    expect(far.positions).toHaveLength(9);
    expect([...far.indices]).toEqual([0, 1, 2]);
  });
});

describe('bakeBlades', () => {
  it('repeats the shape per blade, each vertex carrying its blade, indices offset', () => {
    const pattern = bladePattern(4, 8, 1);
    const shape = bladeShape(3);
    const baked = bakeBlades(pattern, 5, shape);
    expect(baked.positions).toHaveLength(5 * 7 * 3);
    expect(baked.blades).toHaveLength(5 * 7 * BLADE_STRIDE);
    expect(baked.indicesPerBlade).toBe(15);
    expect(baked.indices).toHaveLength(5 * 15);
    // Blade 3, vertex 6 (the tip): blade 3's data, the shape's tip.
    const v = 3 * 7 + 6;
    expect([...baked.blades.slice(v * 4, v * 4 + 4)]).toEqual([...pattern.slice(12, 16)]);
    expect([...baked.positions.slice(v * 3, v * 3 + 3)]).toEqual([0, 1, 0]);
    expect([...baked.indices.slice(15, 30)]).toEqual([...shape.indices].map((i) => i + 7));
  });

  it('stops at the pattern\u2019s end', () => {
    const pattern = bladePattern(2, 8, 1);
    expect(bakeBlades(pattern, 100, bladeShape(1)).indices).toHaveLength(4 * 3);
  });
});

describe('ringFor', () => {
  it('takes the tier\u2019s radius (PRD §6.1: 20/35/55/80 m) and density, less on WebGL', () => {
    const radii = QUALITY_TIERS.map(
      (tier) => ringFor(QUALITY_PRESETS[tier], false, GRASS_TUNING).radiusM,
    );
    expect(radii).toEqual([20, 35, 55, 80]);
    for (const tier of QUALITY_TIERS) {
      const settings = QUALITY_PRESETS[tier];
      const webgpu = ringFor(settings, false, GRASS_TUNING);
      const webgl = ringFor(settings, true, GRASS_TUNING);
      expect(webgpu.density).toBe(settings.vegetation.density);
      expect(webgl.radiusM).toBeLessThan(webgpu.radiusM);
      expect(webgl.density).toBeLessThan(webgpu.density);
    }
  });

  it('sizes the ring field to cover the radius and a margin', () => {
    for (const r of [20, 44, 55, 80]) {
      const size = fieldSizeFor(r);
      expect(size % 2).toBe(0);
      expect(size / 2).toBeGreaterThanOrEqual(r + 2);
    }
  });
});
