import { ATMOSPHERIC_WALK } from '@content/levels/slice';
import { describe, expect, it } from 'vitest';
import { bearingOf, stagesDue } from './atmospheric-walk';

const STAGES = ATMOSPHERIC_WALK.stages;

describe('the Atmospheric Walk', () => {
  it('fires each stage once, in order, as the walk reaches it', () => {
    expect(stagesDue(STAGES, 0, 0)).toHaveLength(1);
    expect(stagesDue(STAGES, 1, 100)).toHaveLength(0);
    expect(stagesDue(STAGES, 1, 600).map((s) => s.atM)).toEqual([180, 560]);
    // A jump far ahead fires everything left, the reveal last.
    const rest = stagesDue(STAGES, 1, 5000);
    expect(rest.at(-1)?.reveal).toBeDefined();
    expect(stagesDue(STAGES, STAGES.length, 5000)).toHaveLength(0);
  });

  it('builds the weather toward the storm before the reveal', () => {
    const order = STAGES.flatMap((s) => (s.weather ? [s.weather.id] : []));
    expect(order).toEqual(['drizzle', 'rain', 'storm']);
    const revealAt = STAGES.find((s) => s.reveal)?.atM ?? 0;
    expect(Math.max(...STAGES.filter((s) => s.weather).map((s) => s.atM))).toBeLessThan(revealAt);
  });

  it('reads compass bearings: north +z, east +x', () => {
    expect(bearingOf(0, 1)).toBeCloseTo(0);
    expect(bearingOf(1, 0)).toBeCloseTo(90);
    expect(bearingOf(0, -1)).toBeCloseTo(180);
    expect(bearingOf(-1, 0)).toBeCloseTo(270);
  });
});
