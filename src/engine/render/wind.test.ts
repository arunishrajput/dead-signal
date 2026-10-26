import { describe, expect, it } from 'vitest';
import type { WindSettings } from './wind';
import { createWind } from './wind';

const CALM_DIRECTION: WindSettings = {
  directionDeg: 90,
  strength: 0.5,
  gust: { amount: 0.9, scaleM: 60, speedMps: 8 },
  wander: { deg: 0, periodS: 100 },
};

describe('wind', () => {
  it('blows towards its direction (degrees from +z towards +x)', () => {
    const wind = createWind(CALM_DIRECTION);
    const d = wind.uniforms.direction.value;
    expect(d.x).toBeCloseTo(1, 6);
    expect(d.y).toBeCloseTo(0, 6);
    wind.set({ directionDeg: 180 });
    expect(wind.uniforms.direction.value.y).toBeCloseTo(-1, 6);
  });

  it('averages about its strength, with gusts well above it and never below zero', () => {
    const wind = createWind(CALM_DIRECTION);
    let sum = 0;
    let max = 0;
    let min = Number.POSITIVE_INFINITY;
    let n = 0;
    for (let x = -1000; x < 1000; x += 13) {
      for (let z = -1000; z < 1000; z += 13) {
        const w = wind.at(x, z);
        sum += w;
        max = Math.max(max, w);
        min = Math.min(min, w);
        n++;
      }
    }
    expect(sum / n).toBeGreaterThan(0.5 * 0.8);
    expect(sum / n).toBeLessThan(0.5 * 1.2);
    expect(max).toBeGreaterThan(0.5 * 1.4);
    expect(min).toBeGreaterThanOrEqual(0);
  });

  it('carries the gusts downwind as time passes', () => {
    const wind = createWind(CALM_DIRECTION);
    const before = [0, 17, 45, 90].map((x) => wind.at(x, 30));
    wind.update(2.5); // 20 m downwind (+x)
    const after = [0, 17, 45, 90].map((x) => wind.at(x + 20, 30));
    after.forEach((w, i) => {
      expect(w).toBeCloseTo(before[i] ?? 0, 6);
    });
    expect(wind.timeS).toBeCloseTo(2.5, 9);
    expect(wind.uniforms.time.value).toBeCloseTo(2.5, 9);
    expect(wind.uniforms.offset.value.x).toBeCloseTo(20, 6);
  });

  it('wanders within its swing, and scales with strength', () => {
    const wind = createWind({ ...CALM_DIRECTION, wander: { deg: 20, periodS: 60 } });
    for (let t = 0; t < 300; t++) {
      wind.update(1);
      const d = wind.uniforms.direction.value;
      const deg = (Math.atan2(d.x, d.y) * 180) / Math.PI;
      expect(Math.abs(deg - 90)).toBeLessThanOrEqual(20 + 1e-6);
    }
    const at = wind.at(12, 34);
    wind.set({ strength: 1 });
    expect(wind.at(12, 34)).toBeCloseTo(at * 2, 6);
  });

  it('sets its strength alone (the weather) without touching the settings it was made from', () => {
    const wind = createWind(CALM_DIRECTION);
    const at = wind.at(5, 6);
    wind.setStrength(1.5);
    expect(wind.at(5, 6)).toBeCloseTo(at * 3, 6);
    expect(wind.settings.strength).toBe(1.5);
    expect(wind.uniforms.strength.value).toBe(1.5);
    expect(CALM_DIRECTION.strength).toBe(0.5);
  });
});
