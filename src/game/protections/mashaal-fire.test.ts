import { describe, expect, it } from 'vitest';
import { burnMashaal, createMashaalFire, lightMashaal, mashaalLevel } from './mashaal-fire';

describe('the mashaal’s fire (P17.2)', () => {
  it('lights once, burns down and goes out', () => {
    const f = createMashaalFire();
    expect(lightMashaal(f, 120)).toBe(true);
    expect(lightMashaal(f, 120)).toBe(false);
    expect(burnMashaal(f, 100)).toBe(false);
    expect(f.leftS).toBe(20);
    expect(burnMashaal(f, 25)).toBe(true);
    expect(f.lit).toBe(false);
    expect(burnMashaal(f, 1)).toBe(false);
  });

  it('burns full, then shrinks over its last seconds', () => {
    const f = createMashaalFire();
    expect(mashaalLevel(f, 15)).toBe(0);
    lightMashaal(f, 120);
    expect(mashaalLevel(f, 15)).toBe(1);
    burnMashaal(f, 112.5);
    expect(mashaalLevel(f, 15)).toBeCloseTo(0.675);
  });
});
