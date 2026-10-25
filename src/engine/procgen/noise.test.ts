import { describe, expect, it } from 'vitest';
import { createSimplex2, createSimplex3, fbm2, fbm3, ridged2, warp2 } from './noise';

const grid = (f: (x: number, y: number) => number): number[] => {
  const out: number[] = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) out.push(f(x * 0.37, y * 0.53));
  return out;
};

describe('noise', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = createSimplex2('terrain', 7);
    const b = createSimplex2('terrain', 7);
    const c = createSimplex2('terrain', 8);
    expect(grid(a)).toEqual(grid(b));
    expect(grid(a)).not.toEqual(grid(c));
    const n3a = createSimplex3('fog');
    const n3b = createSimplex3('fog');
    expect(n3a(1.2, 3.4, 5.6)).toBe(n3b(1.2, 3.4, 5.6));
  });

  it('keeps fbm in [-1, 1] and ridged in [0, 1]', () => {
    const n = createSimplex2('range');
    const n3 = createSimplex3('range');
    const opts = { octaves: 5, frequency: 0.1 };
    for (let i = 0; i < 2000; i++) {
      const x = i * 1.37;
      const y = i * 0.71;
      const f = fbm2(n, x, y, opts);
      const f3 = fbm3(n3, x, y, i * 0.3, opts);
      const r = ridged2(n, x, y, opts);
      expect(f >= -1 && f <= 1).toBe(true);
      expect(f3 >= -1 && f3 <= 1).toBe(true);
      expect(r >= 0 && r <= 1).toBe(true);
    }
  });

  it('reduces to the plain noise for one octave and changes with more', () => {
    const n = createSimplex2('octaves');
    expect(fbm2(n, 3.1, 4.2, { octaves: 1, frequency: 0.5 })).toBe(n(1.55, 2.1));
    expect(fbm2(n, 3.1, 4.2, { octaves: 4, frequency: 0.5 })).not.toBe(n(1.55, 2.1));
  });

  it('warps the domain deterministically by up to the amplitude', () => {
    const n = createSimplex2('warp');
    const out = { x: 0, y: 0 };
    const opts = { octaves: 3, frequency: 0.05, amplitude: 4 };
    warp2(n, 10, 20, opts, out);
    const first = { ...out };
    warp2(n, 10, 20, opts, out);
    expect(out).toEqual(first);
    expect(Math.abs(out.x - 10)).toBeLessThanOrEqual(4);
    expect(Math.abs(out.y - 20)).toBeLessThanOrEqual(4);
    expect(out.x !== 10 || out.y !== 20).toBe(true);
  });
});
