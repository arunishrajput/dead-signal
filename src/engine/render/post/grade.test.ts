import { describe, expect, it } from 'vitest';
import type { GradeParams } from './grade';
import { buildGradeLut, gradeColor, hueDeg, IDENTITY_GRADE, warmth } from './grade';

const chroma = ([r, g, b]: readonly [number, number, number]): number =>
  Math.max(r, g, b) - Math.min(r, g, b);

describe('gradeColor', () => {
  it('leaves colours alone with the identity grade', () => {
    for (const c of [
      [0, 0, 0],
      [1, 1, 1],
      [0.2, 0.5, 0.8],
      [0.9, 0.4, 0.1],
    ] as const) {
      const out = gradeColor(c, IDENTITY_GRADE);
      for (let i = 0; i < 3; i++) expect(out[i]).toBeCloseTo(c[i] ?? 0, 6);
    }
  });

  it('desaturates greens and blues but spares warm hues', () => {
    const p: GradeParams = { ...IDENTITY_GRADE, saturation: 0.6, warmKeep: 1 };
    const green: [number, number, number] = [0.2, 0.5, 0.25];
    const sodium: [number, number, number] = [0.95, 0.55, 0.15];
    expect(chroma(gradeColor(green, p))).toBeCloseTo(chroma(green) * 0.6, 3);
    expect(chroma(gradeColor(sodium, p))).toBeCloseTo(chroma(sodium), 3);
  });

  it('keeps black black and white white under contrast and a split tone', () => {
    const p: GradeParams = {
      ...IDENTITY_GRADE,
      contrast: 1.3,
      pivot: 0.4,
      shadowTint: [0.95, 1, 1.05],
      highlightTint: [1.04, 1, 0.96],
    };
    expect(gradeColor([0, 0, 0], p)).toEqual([0, 0, 0]);
    const white = gradeColor([1, 1, 1], p);
    expect(Math.min(...white)).toBeGreaterThan(0.95);
    // Darker shadows, brighter highlights about the pivot.
    expect(
      gradeColor([0.2, 0.2, 0.2], { ...IDENTITY_GRADE, contrast: 1.3, pivot: 0.4 })[0],
    ).toBeLessThan(0.2);
    expect(
      gradeColor([0.7, 0.7, 0.7], { ...IDENTITY_GRADE, contrast: 1.3, pivot: 0.4 })[0],
    ).toBeGreaterThan(0.7);
  });
});

describe('hue and warmth', () => {
  it('reads hues and calls red through amber warm', () => {
    expect(hueDeg(1, 0, 0)).toBeCloseTo(0);
    expect(hueDeg(0, 1, 0)).toBeCloseTo(120);
    expect(hueDeg(0, 0, 1)).toBeCloseTo(240);
    expect(warmth(1, 0.5, 0)).toBe(1); // 30°: amber
    expect(warmth(1, 0, 0.1)).toBe(1); // 354°: red
    expect(warmth(0, 1, 0)).toBe(0);
    expect(warmth(0, 0, 1)).toBe(0);
  });
});

describe('buildGradeLut', () => {
  it('lays red along x, green along y, blue along z', () => {
    const size = 4;
    const lut = buildGradeLut(IDENTITY_GRADE, size);
    expect(lut.length).toBe(size ** 3 * 4);
    const at = (x: number, y: number, z: number): number[] => {
      const i = ((z * size + y) * size + x) * 4;
      return [lut[i] ?? -1, lut[i + 1] ?? -1, lut[i + 2] ?? -1, lut[i + 3] ?? -1];
    };
    expect(at(0, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(at(3, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(at(0, 3, 0)).toEqual([0, 255, 0, 255]);
    expect(at(0, 0, 3)).toEqual([0, 0, 255, 255]);
  });
});
