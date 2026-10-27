import { FOOTSTEPS } from '@content/audio/footsteps';
import { SURFACES } from '@content/world/surfaces';
import { createAudioRng } from '@engine/audio/dsp/noise';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import {
  footstepIds,
  heardSurface,
  layerIds,
  pickVariant,
  roadPuddle,
  speedGain,
  wetLevel,
} from './footsteps';

describe('speedGain', () => {
  it('is quieter crouching than walking, loudest sprinting, clamped beyond', () => {
    expect(speedGain(0)).toBeCloseTo(0.35);
    expect(speedGain(0.9)).toBeCloseTo(0.35);
    expect(speedGain(1.6)).toBeCloseTo(0.6);
    expect(speedGain(5.2)).toBeCloseTo(1);
    expect(speedGain(9)).toBe(1);
    expect(speedGain(1.25)).toBeGreaterThan(0.35);
    expect(speedGain(1.25)).toBeLessThan(0.6);
  });
});

describe('wetLevel', () => {
  it('is 0 until `from`, 1 when soaked', () => {
    expect(wetLevel(0.2, 0.35)).toBe(0);
    expect(wetLevel(1, 0.35)).toBe(1);
    expect(wetLevel(0.675, 0.35)).toBeCloseTo(0.5);
  });
});

describe('roadPuddle', () => {
  it('never splashes on a dry road; on a soaked one, about the share of spots, always the same ones', () => {
    expect(roadPuddle(3, 4, 0.2)).toBe(false);
    let wet = 0;
    let n = 0;
    for (let x = 0; x < 80; x += 0.8) {
      for (let z = 0; z < 80; z += 0.8) {
        n += 1;
        if (roadPuddle(x, z, 1)) wet += 1;
      }
    }
    expect(wet / n).toBeGreaterThan(FOOTSTEPS.roadPuddles.share * 0.6);
    expect(wet / n).toBeLessThan(FOOTSTEPS.roadPuddles.share * 1.4);
    expect(roadPuddle(12.3, 45.6, 1)).toBe(roadPuddle(12.4, 45.7, 1));
  });
});

describe('footstep content', () => {
  it('names a sound for every surface, and every recorded one exists', () => {
    for (const surface of SURFACES) expect(FOOTSTEPS.surfaces[surface].length).toBeGreaterThan(0);
    const ids = footstepIds();
    expect(ids.length).toBeGreaterThan(30);
    for (const id of ids) expect(Object.hasOwn(ASSETS, id), id).toBe(true);
  });

  it('numbers a layer’s variants from 01', () => {
    expect(layerIds({ sounds: 'sfx/step-tin', count: 3, gain: 1, rate: 1 })).toEqual([
      'sfx/step-tin-01',
      'sfx/step-tin-02',
      'sfx/step-tin-03',
    ]);
    expect(layerIds({ synth: 'splash', gain: 1, rate: 1 })).toEqual([]);
  });
});

describe('pickVariant', () => {
  it('never repeats the last pick when there is a choice, and covers them all', () => {
    const rng = createAudioRng(9);
    let last = -1;
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const pick = pickVariant(rng, 5, last);
      expect(pick).not.toBe(last);
      expect(pick).toBeGreaterThanOrEqual(0);
      expect(pick).toBeLessThan(5);
      seen.add(pick);
      last = pick;
    }
    expect(seen.size).toBe(5);
    expect(pickVariant(rng, 1, 0)).toBe(0);
  });
});

describe('heardSurface', () => {
  it('hears soaked forest floor as mud, and leaves the rest alone', () => {
    expect(heardSurface('dirt', 0.3)).toBe('dirt');
    expect(heardSurface('dirt', 0.8)).toBe('mud');
    expect(heardSurface('stone', 1)).toBe('stone');
  });
});
