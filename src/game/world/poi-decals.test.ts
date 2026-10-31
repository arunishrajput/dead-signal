import type { PoiPrefabInput } from '@content/schemas/prefab.schema';
import { DECAL_MOTIFS, PoiPrefabSchema, PREFAB_DEFAULTS } from '@content/schemas/prefab.schema';
import { createRng } from '@engine/procgen';
import { expandPrefab } from '@game/buildings/prefab-expand';
import { describe, expect, it } from 'vitest';
import type { DecalFace } from './poi-decals';
import {
  cellOf,
  DECAL_MOTIF_PAINTERS,
  decalGeometry,
  decalPixels,
  monthSheet,
  packDecals,
  paintDecalAtlas,
} from './poi-decals';

// Decals (P10.6): the atlas's packing, the motif list, painting (against a recording stand-in for
// a 2D context: Node has no canvas) and the meshes' world placement.

const D = PREFAB_DEFAULTS.decals;

type Call = { readonly name: string; readonly args: readonly unknown[] };

/** A 2D context that records every call and every `font` set; text measures 50 px a letter. */
function recordingContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      const name = String(key);
      if (name === 'createLinearGradient' || name === 'createRadialGradient') {
        return (...args: unknown[]) => {
          calls.push({ name, args });
          return { addColorStop: () => {} };
        };
      }
      if (name === 'measureText') {
        return (text: string) => ({
          width: text.length * 50,
          actualBoundingBoxAscent: 70,
          actualBoundingBoxDescent: 10,
        });
      }
      return (...args: unknown[]) => {
        calls.push({ name, args });
      };
    },
    set(target, key, value) {
      target[key] = value;
      if (key === 'font' || key === 'globalCompositeOperation') {
        calls.push({ name: String(key), args: [value] });
      }
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const overlaps = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('packDecals', () => {
  it('packs into the smallest power-of-two square, apart and inside', () => {
    const items = [
      { key: 'a', w: 380, h: 100 },
      { key: 'b', w: 180, h: 255 },
      { key: 'c', w: 160, h: 240 },
      { key: 'd', w: 120, h: 180 },
    ];
    const layout = packDecals(items, 4096);
    expect(layout.size).toBe(512);
    const rects = [...layout.rects.values(), layout.back];
    expect(layout.rects.size).toBe(4);
    for (const [i, r] of rects.entries()) {
      expect(r.x).toBeGreaterThanOrEqual(8);
      expect(r.y).toBeGreaterThanOrEqual(8);
      expect(r.x + r.w).toBeLessThanOrEqual(layout.size - 8);
      expect(r.y + r.h).toBeLessThanOrEqual(layout.size - 8);
      for (const other of rects.slice(i + 1)) expect(overlaps(r, other)).toBe(false);
    }
    expect(layout.rects.get('a')).toMatchObject({ w: 380, h: 100 });
  });

  it('starts at 256 px and grows only as far as it must', () => {
    expect(packDecals([{ key: 'a', w: 100, h: 100 }], 4096).size).toBe(256);
    const many = Array.from({ length: 40 }, (_, i) => ({ key: `k${i}`, w: 300, h: 200 }));
    expect(packDecals(many, 4096).size).toBe(2048);
  });

  it('refuses duplicates and what doesn’t fit', () => {
    expect(() =>
      packDecals(
        [
          { key: 'a', w: 10, h: 10 },
          { key: 'a', w: 10, h: 10 },
        ],
        4096,
      ),
    ).toThrow(/duplicate key a/);
    expect(() => packDecals([{ key: 'big', w: 3000, h: 100 }], 2048)).toThrow(/don't fit/);
  });

  it('sizes each kind at its resolution and maps cells to UVs, v up', () => {
    expect(decalPixels({ kind: 'board', sizeM: [1.8, 0.48] })).toEqual([
      Math.round(1.8 * D.pxPerM.board),
      Math.round(0.48 * D.pxPerM.board),
    ]);
    expect(decalPixels({ kind: 'calendar', sizeM: [0.4, 0.6] })[1]).toBe(
      Math.round(0.6 * D.pxPerM.calendar),
    );
    expect(cellOf({ x: 0, y: 0, w: 128, h: 64 }, 256)).toEqual({
      u0: 0,
      u1: 0.5,
      v0: 0.75,
      v1: 1,
    });
  });
});

describe('monthSheet', () => {
  it('knows a month’s first weekday and length', () => {
    // August 1986 began on a Friday; August 1997 on a Friday too.
    expect(monthSheet('1986-08')).toEqual({
      hi: 'अगस्त',
      en: 'AUGUST',
      year: 1986,
      firstWeekday: 5,
      days: 31,
    });
    expect(monthSheet('1997-08').firstWeekday).toBe(5);
    expect(monthSheet('1996-02').days).toBe(29);
    expect(monthSheet('1997-02').days).toBe(28);
  });
});

describe('motifs and painting', () => {
  it('has a painter for every motif the schema allows, and each draws', () => {
    expect(Object.keys(DECAL_MOTIF_PAINTERS).sort()).toEqual([...DECAL_MOTIFS].sort());
    for (const motif of DECAL_MOTIFS) {
      const { ctx, calls } = recordingContext();
      DECAL_MOTIF_PAINTERS[motif](ctx, 10, 20, 200, 300, createRng('test', motif));
      const draws = calls.filter((c) => c.name === 'fill' || c.name === 'stroke');
      expect(draws.length, motif).toBeGreaterThan(2);
      // Saved and restored: a motif leaves the context as it found it.
      expect(calls.filter((c) => c.name === 'save').length, motif).toBe(
        calls.filter((c) => c.name === 'restore').length,
      );
    }
  });

  it('paints each kind with its font, its lines and (calendars) the month’s days', () => {
    const faces: DecalFace[] = [
      {
        key: 'board',
        kind: 'board',
        sizeM: [1.8, 0.48],
        lines: [
          { text: 'STD · ISD · PCO', size: 0.42 },
          { text: 'एस.टी.डी. · पी.सी.ओ.', size: 0.36 },
        ],
        paint: '#e6bd1e',
      },
      {
        key: 'poster',
        kind: 'poster',
        sizeM: [0.6, 0.85],
        lines: [
          { text: 'रात का मुसाफ़िर', size: 0.4 },
          { text: 'RAAT KA MUSAFIR', size: 0.2 },
        ],
        art: 'moon',
      },
      {
        key: 'calendar',
        kind: 'calendar',
        sizeM: [0.4, 0.6],
        lines: [{ text: 'पंत किराना भंडार', size: 0.8 }],
        art: 'lotus',
        month: '1986-08',
      },
    ];
    const layout = packDecals(
      faces.map((f) => {
        const [w, h] = decalPixels(f);
        return { key: f.key, w, h };
      }),
      D.atlasMaxPx,
    );
    const { ctx, calls } = recordingContext();
    paintDecalAtlas(ctx, faces, layout, { painted: 'Kalam', print: 'Mukta' });
    const texts = calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0]));
    for (const f of faces) for (const l of f.lines) expect(texts).toContain(l.text);
    expect(texts).toContain('अगस्त 1986  ·  AUGUST');
    for (let day = 1; day <= 31; day++) expect(texts).toContain(`${day}`);
    expect(texts).not.toContain('32');
    const fonts = calls.filter((c) => c.name === 'font').map((c) => String(c.args[0]));
    expect(fonts.some((f) => f.includes('"Kalam"'))).toBe(true);
    expect(fonts.some((f) => f.includes('"Mukta"'))).toBe(true);
    // The poster's tears and the calendar's nail hole cut the atlas's alpha.
    expect(
      calls.some((c) => c.name === 'globalCompositeOperation' && c.args[0] === 'destination-out'),
    ).toBe(true);
  });

  it('paints the same pixels for the same key', () => {
    const face: DecalFace = { key: 'k', kind: 'poster', sizeM: [0.5, 0.7], lines: [], art: 'rose' };
    const layout = packDecals([{ key: 'k', w: 150, h: 210 }], 1024);
    const a = recordingContext();
    const b = recordingContext();
    paintDecalAtlas(a.ctx, [face], layout, { painted: 'P', print: 'Q' });
    paintDecalAtlas(b.ctx, [face], layout, { painted: 'P', print: 'Q' });
    expect(JSON.stringify(a.calls)).toBe(JSON.stringify(b.calls));
  });
});

describe('world placement', () => {
  const input: PoiPrefabInput = {
    id: 'prefab:sample',
    poi: 'poi:sample',
    decals: [
      {
        id: 'sign',
        kind: 'board',
        position: [1, 2, 3],
        sizeM: [2, 0.5],
        lines: [{ text: 'X', size: 0.5 }],
      },
      { kind: 'poster', position: [-2, 1.5, 0], yawDeg: 90, sizeM: [0.6, 0.8], interior: true },
    ],
  };
  const prefab = PoiPrefabSchema.parse(input);

  it('carries decals to world space with the POI’s turn and their keys', () => {
    const e = expandPrefab(prefab, { x: 100, y: 10, z: -50, yawDeg: 180 });
    const [sign, poster] = e.decals;
    expect(sign?.key).toBe('poi:sample/decal:sign');
    expect(sign?.id).toBe('poi:sample/decal:sign');
    expect(sign?.position[0]).toBeCloseTo(99);
    expect(sign?.position[1]).toBeCloseTo(12);
    expect(sign?.position[2]).toBeCloseTo(-53);
    expect(Math.abs(sign?.yawRad ?? 0)).toBeCloseTo(Math.PI);
    expect(sign?.interior).toBe(false);
    expect(sign?.lines).toEqual([{ text: 'X', size: 0.5 }]);
    expect(poster?.key).toBe('poi:sample/decal:#1');
    expect(poster?.id).toBeUndefined();
    expect(poster?.position[0]).toBeCloseTo(102);
    expect(poster?.yawRad).toBeCloseTo(-Math.PI / 2);
    expect(poster?.interior).toBe(true);
  });

  it('builds paper as a quad off the wall and a board as a plank, facing their yaw', () => {
    const e = expandPrefab(prefab, { x: 0, y: 0, z: 0, yawDeg: 0 });
    const cell = { u0: 0.125, u1: 0.375, v0: 0.5, v1: 0.625 };
    const back = { u0: 0.875, u1: 0.9375, v0: 0.875, v1: 0.9375 };
    const cells = new Map(e.decals.map((d) => [d.key, cell]));
    const g = decalGeometry(e.decals, cells, back);
    if (!g) throw new Error('no geometry');
    // Board: front + four sides (no back against the wall); poster: one quad.
    expect(g.getAttribute('position').count).toBe(20 + 4);
    expect(g.getIndex()?.count).toBe(30 + 6);
    expect(g.getIndex()?.array).toBeInstanceOf(Uint16Array);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const uvs = g.getAttribute('uv');
    // The board's front: z = 3 + gap + depth, normal +z, the cell's corners.
    for (let i = 0; i < 4; i++) {
      expect(pos.getZ(i)).toBeCloseTo(3 + D.gapM + D.boardDepthM);
      expect(nor.getZ(i)).toBeCloseTo(1);
      expect(uvs.getX(i)).toBeGreaterThanOrEqual(cell.u0);
      expect(uvs.getX(i)).toBeLessThanOrEqual(cell.u1);
    }
    expect(Math.min(pos.getX(0), pos.getX(2))).toBeCloseTo(0);
    expect(Math.max(pos.getX(0), pos.getX(2))).toBeCloseTo(2);
    expect(Math.min(pos.getY(0), pos.getY(2))).toBeCloseTo(1.75);
    // Its sides show the edge patch.
    for (let i = 4; i < 20; i++) expect(uvs.getX(i)).toBeGreaterThanOrEqual(back.u0);
    // The poster, turned 90°: it looks along +x, `gap` off the wall at x = −2.
    for (let i = 20; i < 24; i++) {
      expect(pos.getX(i)).toBeCloseTo(-2 + D.gapM);
      expect(nor.getX(i)).toBeCloseTo(1);
    }
    // Counter-clockwise from outside: each triangle's normal agrees with the vertex normals.
    const idx = g.getIndex()?.array ?? [];
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] ?? 0, idx[t + 1] ?? 0, idx[t + 2] ?? 0];
      const ux = pos.getX(b) - pos.getX(a);
      const uy = pos.getY(b) - pos.getY(a);
      const uz = pos.getZ(b) - pos.getZ(a);
      const vx = pos.getX(c) - pos.getX(a);
      const vy = pos.getY(c) - pos.getY(a);
      const vz = pos.getZ(c) - pos.getZ(a);
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const dot = (n[0] ?? 0) * nor.getX(a) + (n[1] ?? 0) * nor.getY(a) + (n[2] ?? 0) * nor.getZ(a);
      expect(dot).toBeGreaterThan(0);
    }
  });

  it('skips decals missing from the atlas and returns null for none', () => {
    const e = expandPrefab(prefab, { x: 0, y: 0, z: 0, yawDeg: 0 });
    const back = { u0: 0, u1: 0, v0: 0, v1: 0 };
    expect(decalGeometry(e.decals, new Map(), back)).toBeNull();
    expect(decalGeometry([], new Map(), back)).toBeNull();
  });
});
