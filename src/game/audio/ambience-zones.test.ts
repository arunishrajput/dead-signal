import { AMBIENCE } from '@content/audio/ambience';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import {
  createZoneSampler,
  createZoneWeights,
  distanceToPolyline,
  layerLevel,
  nightLevel,
  rainHardness,
  shotDue,
} from './ambience-zones';

const sample = createZoneSampler(KALAGHAT, AMBIENCE.river);

describe('createZoneSampler', () => {
  it('is all forest (the default biome) in the middle of nowhere', () => {
    const w = sample(-700, 700, 0, createZoneWeights());
    expect(w.forest).toBeCloseTo(1);
    expect(w.town).toBe(0);
    expect(w.river).toBe(0);
  });

  it('is town at the bazaar chowk and blends at its edge', () => {
    const w = sample(0, 0, 0, createZoneWeights());
    expect(w.town).toBeCloseTo(1);
    // 150 m radius, 60 m blend: half way out at ~180 m.
    const edge = sample(180, 0, 0, createZoneWeights());
    expect(edge.town).toBeGreaterThan(0.3);
    expect(edge.town).toBeLessThan(0.7);
    expect(edge.town + edge.forest).toBeCloseTo(1);
  });

  it('weighs the river by distance from its course', () => {
    // The bridge (380, −250) is on the river's line.
    expect(sample(380, -250, 0, createZoneWeights()).river).toBeCloseTo(1);
    expect(sample(380 - 300, -250, 0, createZoneWeights()).river).toBe(0);
    const mid = sample(380 - 70, -250, 0, createZoneWeights()).river;
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.8);
  });

  it('fades the outdoor zones by the interior weight', () => {
    const w = sample(0, 0, 0.75, createZoneWeights());
    expect(w.interior).toBe(0.75);
    expect(w.town).toBeCloseTo(0.25);
  });

  it('changes continuously along a walk (no jumps between zones)', () => {
    const w = createZoneWeights();
    let prev = { ...sample(-400, 0, 0, w) };
    for (let x = -400; x <= 600; x += 1) {
      const next = sample(x, -100, 0, w);
      for (const zone of Object.keys(next) as (keyof typeof next)[]) {
        expect(Math.abs(next[zone] - prev[zone])).toBeLessThan(0.05);
      }
      prev = { ...next };
    }
  });

  it('without a world, sets only the interior', () => {
    const w = createZoneSampler(null, AMBIENCE.river)(0, 0, 0.5, createZoneWeights());
    expect(w.interior).toBe(0.5);
    expect(w.forest + w.town + w.river).toBe(0);
  });
});

describe('distanceToPolyline', () => {
  it('measures to the nearest segment', () => {
    const line = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    expect(distanceToPolyline(line, 5, 3)).toBeCloseTo(3);
    expect(distanceToPolyline(line, 13, 5)).toBeCloseTo(3);
    expect(distanceToPolyline(line, -4, 3)).toBeCloseTo(5);
  });
});

describe('nightLevel', () => {
  const night = AMBIENCE.night;
  it('is 0 by day, 1 at night, easing through dusk and dawn', () => {
    expect(nightLevel(12 * 60, night)).toBe(0);
    expect(nightLevel(23 * 60, night)).toBe(1);
    expect(nightLevel(2 * 60, night)).toBe(1);
    expect(nightLevel(19 * 60, night)).toBeCloseTo(0.5);
    expect(nightLevel(5 * 60 + 30, night)).toBeCloseTo(0.5);
  });
});

describe('layerLevel', () => {
  const w = createZoneWeights();
  w.meadow = 1;
  const insects = AMBIENCE.beds.find((b) => b.id === 'bed:insects');
  const frogs = AMBIENCE.beds.find((b) => b.id === 'bed:frogs');

  it('sums zones, scales by night and by rain', () => {
    if (!insects || !frogs) throw new Error('missing beds');
    expect(layerLevel(insects, w, 1, 0)).toBeCloseTo(1);
    expect(layerLevel(insects, w, 0, 0)).toBeCloseTo(0.12);
    // Crickets hush in the rain; frogs swell.
    expect(layerLevel(insects, w, 1, 1)).toBeCloseTo(0.15);
    expect(layerLevel(frogs, w, 1, 1)).toBeGreaterThan(layerLevel(frogs, w, 1, 0));
  });
});

describe('rainHardness', () => {
  it('moves toward tin in town and stays soft in the forest', () => {
    const w = createZoneWeights();
    w.forest = 1;
    expect(rainHardness(AMBIENCE.rainHardness, w)).toBeCloseTo(0.15);
    w.forest = 0;
    w.town = 1;
    expect(rainHardness(AMBIENCE.rainHardness, w)).toBeCloseTo(0.75);
  });
});

describe('shotDue', () => {
  it('counts down at the zone level and never fires at 0', () => {
    const s = { untilS: 10 };
    expect(shotDue(s, 100, 0)).toBe(false);
    expect(shotDue(s, 8, 0.5)).toBe(false);
    expect(s.untilS).toBeCloseTo(6);
    expect(shotDue(s, 6, 1)).toBe(true);
  });
});

describe('ambience content', () => {
  it('names only recorded sounds that were built', async () => {
    const { ASSETS } = await import('@generated/assets');
    for (const shot of AMBIENCE.oneShots) {
      if (!shot.sounds) continue;
      for (let i = 1; i <= shot.variants; i++) {
        const id = `${shot.sounds}-${String(i).padStart(2, '0')}`;
        expect(Object.hasOwn(ASSETS, id), id).toBe(true);
      }
    }
  });
});
