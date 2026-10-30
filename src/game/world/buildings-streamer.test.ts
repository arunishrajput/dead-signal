import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import { describe, expect, it } from 'vitest';
import type { StreamedPoi, StreamerTuning } from './buildings-streamer';
import {
  createStreamedPoi,
  everyWithin,
  footprintDistance,
  interiorFade,
  nextToBuild,
  setBuiltBounds,
  tierAt,
  updateStreamedPoi,
  viewDistanceM,
  wantsBuild,
} from './buildings-streamer';

const TUNING: StreamerTuning = { nearM: 120, fadeM: 15, hysteresisM: 8, buildMarginM: 48 };
const VIEW_M = viewDistanceM(5, 64); // High: 320 m

/** The POI's state after the focus walks along +x through `xs`, from its centre at the origin. */
function walk(poi: StreamedPoi, xs: readonly number[]): StreamedPoi['tier'][] {
  return xs.map((x) => {
    updateStreamedPoi(poi, x, 0, VIEW_M, TUNING);
    return poi.tier;
  });
}

describe('buildings streamer', () => {
  it('validates its tuning', () => {
    expect(BUILDINGS_TUNING.nearM).toBeGreaterThan(BUILDINGS_TUNING.fadeM);
    expect(BUILDINGS_TUNING.budgetMs.play).toBeLessThanOrEqual(1);
  });

  it('measures to the pad circle before the build and to the shell bounds after', () => {
    const poi = createStreamedPoi('poi:a', 0, 0, 40);
    expect(footprintDistance(poi.footprint, 100, 0)).toBeCloseTo(60);
    expect(footprintDistance(poi.footprint, 10, 10)).toBe(0);
    setBuiltBounds(poi, { min: [-5, 0, -3], max: [15, 9, 4] });
    expect(footprintDistance(poi.footprint, 100, 0)).toBeCloseTo(85);
    // Off a corner: the corner is the nearest point.
    expect(footprintDistance(poi.footprint, 18, 8)).toBeCloseTo(5);
    expect(footprintDistance(poi.footprint, 0, 0)).toBe(0);
  });

  it('goes near, shell and hidden with hysteresis at each boundary', () => {
    const poi = createStreamedPoi('poi:a', 0, 0, 0);
    // Walking in from afar: each switch happens only hysteresisM inside its boundary.
    expect(walk(poi, [400, 325, 315, 311, 200, 115, 113, 111, 0])).toEqual([
      'hidden',
      'hidden',
      'hidden',
      'shell',
      'shell',
      'shell',
      'shell',
      'near',
      'near',
    ]);
    // And out again: only hysteresisM beyond.
    expect(walk(poi, [120, 127, 129, 300, 327, 329])).toEqual([
      'near',
      'near',
      'shell',
      'shell',
      'shell',
      'hidden',
    ]);
  });

  it('settles the right tier from any start at once (a teleport)', () => {
    expect(tierAt(0, 'hidden', 120, VIEW_M, 8)).toBe('near');
    expect(tierAt(200, 'near', 120, VIEW_M, 8)).toBe('shell');
    expect(tierAt(1000, 'near', 120, VIEW_M, 8)).toBe('hidden');
  });

  it('fades the interior in over the band inside nearM, without hysteresis', () => {
    expect(interiorFade(130, 120, 15)).toBe(0);
    expect(interiorFade(120, 120, 15)).toBe(0);
    expect(interiorFade(112.5, 120, 15)).toBeCloseTo(0.5);
    expect(interiorFade(105, 120, 15)).toBe(1);
    expect(interiorFade(0, 120, 15)).toBe(1);
    // Continuous: small steps make small changes (no pop at the switch).
    let last = interiorFade(125, 120, 15);
    for (let d = 125; d >= 100; d -= 0.5) {
      const f = interiorFade(d, 120, 15);
      expect(f - last).toBeLessThanOrEqual(0.5 / 15 + 1e-9);
      last = f;
    }
  });

  it('wants a build from the view distance plus the margin', () => {
    const poi = createStreamedPoi('poi:a', 0, 0, 0);
    updateStreamedPoi(poi, VIEW_M + 48, 0, VIEW_M, TUNING);
    expect(wantsBuild(poi, VIEW_M, TUNING)).toBe(true);
    updateStreamedPoi(poi, VIEW_M + 49, 0, VIEW_M, TUNING);
    expect(wantsBuild(poi, VIEW_M, TUNING)).toBe(false);
  });

  it('builds the nearest unbuilt POI that wants one', () => {
    const a = createStreamedPoi('poi:a', 0, 0, 10);
    const b = createStreamedPoi('poi:b', 200, 0, 10);
    const c = createStreamedPoi('poi:c', 2000, 0, 10);
    const pois = [c, b, a];
    for (const p of pois) updateStreamedPoi(p, 150, 0, VIEW_M, TUNING);
    const built = new Set<string>();
    const isBuilt = (p: StreamedPoi) => built.has(p.id);
    expect(nextToBuild(pois, isBuilt, VIEW_M, TUNING)?.id).toBe('poi:b');
    built.add('poi:b');
    expect(nextToBuild(pois, isBuilt, VIEW_M, TUNING)?.id).toBe('poi:a');
    built.add('poi:a');
    // c is beyond the view distance and the margin.
    expect(nextToBuild(pois, isBuilt, VIEW_M, TUNING)).toBeNull();
  });

  it('waits for every POI within a range', () => {
    const a = createStreamedPoi('poi:a', 0, 0, 10);
    const far = createStreamedPoi('poi:far', 3000, 0, 10);
    for (const p of [a, far]) updateStreamedPoi(p, 0, 0, VIEW_M, TUNING);
    expect(everyWithin([a, far], VIEW_M, (p) => p.id === 'poi:a')).toBe(true);
    expect(everyWithin([a, far], VIEW_M, () => false)).toBe(false);
    expect(everyWithin([far], VIEW_M, () => false)).toBe(true);
  });
});
