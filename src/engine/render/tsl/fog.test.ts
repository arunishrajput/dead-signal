import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { FogSettings } from './fog';
import { fogBreakupNoise, fogDepth, SKY_FOG_DISTANCE_M } from './fog';

const HAZE: FogSettings = {
  haze: 0.004,
  hazeTopM: 60,
  layer: 0,
  layerHeightM: 20,
  baseY: -15,
  breakup: 0,
  breakupScaleM: 90,
  breakupReachM: 40,
};
const BANK: FogSettings = { ...HAZE, haze: 0, layer: 0.05, layerHeightM: 30 };

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const factor = (depth: number) => 1 - Math.exp(-depth);

/** Simpson's rule over the layer's density along the segment. */
function integrateLayer(s: FogSettings, a: Vector3, b: Vector3, steps = 2000): number {
  const len = a.distanceTo(b);
  const density = (t: number) => {
    const y = a.y + (b.y - a.y) * t;
    return s.layer * Math.exp(-(y - s.baseY) / s.layerHeightM);
  };
  let sum = density(0) + density(1);
  for (let i = 1; i < steps; i++) sum += density(i / steps) * (i % 2 ? 4 : 2);
  return (sum / (3 * steps)) * len;
}

describe('fogDepth', () => {
  it('is exponential² haze like FogExp2 along a level ray', () => {
    const d = fogDepth(HAZE, v(0, 10, 0), v(320, 10, 0));
    expect(d).toBeCloseTo((0.004 * 320) ** 2, 9);
    // Hides the streaming edge: ≈ 81% fog at 320 m.
    expect(factor(d)).toBeGreaterThan(0.8);
    expect(factor(fogDepth(HAZE, v(0, 10, 0), v(20, 10, 0)))).toBeLessThan(0.01);
  });

  it('thins as a ray climbs out of the haze slab above the eye', () => {
    const level = fogDepth(HAZE, v(0, 0, 0), v(300, 0, 0));
    const ridge = fogDepth(HAZE, v(0, 0, 0), v(300, 120, 0));
    expect(ridge).toBeLessThan(level);
    // 120 m up, the slab (60 m) holds half the ray.
    const len = Math.hypot(300, 120);
    expect(ridge).toBeCloseTo((0.004 * len * 0.5) ** 2, 9);
    // Looking down, all of it counts.
    expect(fogDepth(HAZE, v(0, 120, 0), v(300, 0, 0))).toBeCloseTo((0.004 * len) ** 2, 9);
  });

  it('integrates the ground layer exactly, up, down and level', () => {
    for (const [a, b] of [
      [v(0, 0, 0), v(200, 40, 50)],
      [v(0, 120, 0), v(-300, -10, 80)],
      [v(0, 5, 0), v(150, 5, 0)],
      [v(0, 5, 0), v(150, 5.01, 0)],
      [v(0, -14, 0), v(0, 400, 0)],
    ] as const) {
      expect(fogDepth(BANK, a, b)).toBeCloseTo(integrateLayer(BANK, a, b), 6);
    }
  });

  it('drowns the valley floor more than the bazaar, and a rise more than a ridge', () => {
    const across = (y: number) => fogDepth(BANK, v(0, y, 0), v(100, y, 0));
    expect(across(-15)).toBeGreaterThan(across(0));
    expect(across(0)).toBeGreaterThan(across(45));
    expect(factor(across(-15))).toBeGreaterThan(0.99);
  });

  it('fogs the sky along its ray like the terrain beneath it', () => {
    const eye = v(0, 2, 0);
    const sky = (elevDeg: number, s: FogSettings) => {
      const e = (elevDeg * Math.PI) / 180;
      return factor(
        fogDepth(
          s,
          eye,
          v(Math.cos(e) * SKY_FOG_DISTANCE_M, 2 + Math.sin(e) * SKY_FOG_DISTANCE_M, 0),
        ),
      );
    };
    // The horizon is at least as foggy as the terrain at the streaming edge in front of it.
    expect(sky(0, HAZE)).toBeGreaterThanOrEqual(factor(fogDepth(HAZE, eye, v(320, 2, 0))));
    // Clear weather tints the horizon band, leaves the zenith clear.
    expect(sky(5, HAZE)).toBeGreaterThan(0.95);
    expect(sky(30, HAZE)).toBeLessThan(0.35);
    expect(sky(90, HAZE)).toBeLessThan(0.1);
    // A fog bank swallows most of the sky.
    const bank = { ...BANK, haze: 0.013 };
    expect(sky(30, bank)).toBeGreaterThan(0.9);
    expect(sky(90, bank)).toBeGreaterThan(0.6);
    for (let e = 0; e < 90; e += 5) expect(sky(e, bank)).toBeGreaterThanOrEqual(sky(e + 5, bank));
  });

  it('breaks the layer into patches around the noise, read near the eye', () => {
    const patchy = { ...BANK, breakup: 0.6 };
    const a = v(0, 0, 0);
    const b = v(300, 0, 0);
    const even = fogDepth(BANK, a, b);
    expect(fogDepth(patchy, a, b, () => 0.5)).toBeCloseTo(even, 9);
    expect(fogDepth(patchy, a, b, () => 1)).toBeCloseTo(even * 1.6, 9);
    expect(fogDepth(patchy, a, b, () => 0)).toBeCloseTo(even * 0.4, 9);
    // Read 40 m along the ray, downwind of the drift.
    let at: [number, number] = [0, 0];
    fogDepth(patchy, a, b, (x, z) => {
      at = [x, z];
      return 0.5;
    });
    expect(at[0]).toBeCloseTo(40, 9);
  });

  it('breaks up with a smooth value noise in [0, 1] at its scale', () => {
    let min = 1;
    let max = 0;
    for (let x = 0; x < 1000; x += 7) {
      for (let z = 0; z < 1000; z += 11) {
        const n = fogBreakupNoise(x, z, 90);
        min = Math.min(min, n);
        max = Math.max(max, n);
        // Smooth: a metre moves it a little.
        expect(Math.abs(fogBreakupNoise(x + 1, z, 90) - n)).toBeLessThan(0.05);
      }
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.6);
  });

  it('stays finite anywhere: far below the floor, far above it, at zero length', () => {
    for (const [a, b] of [
      [v(0, -500, 0), v(10, -520, 0)],
      [v(0, 2000, 0), v(5000, -15, 0)],
      [v(3, 4, 5), v(3, 4, 5)],
    ] as const) {
      const d = fogDepth({ ...BANK, haze: 0.01, layerHeightM: 1 }, a, b);
      expect(Number.isFinite(d)).toBe(true);
      expect(d).toBeGreaterThanOrEqual(0);
    }
  });
});
