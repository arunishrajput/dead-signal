import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { SHEET_PLACES } from './places';
import { distToPolyline, drawSheetArt, SHEET, segmentDegAt } from './sheet-art';
import { inBoxes, placeLabels, textBox } from './sheet-labels';

describe('distToPolyline / segmentDegAt', () => {
  const line = [
    [0, 0],
    [10, 0],
    [10, 10],
  ] as const;

  it('measures to the nearest segment', () => {
    expect(distToPolyline(5, 3, line)).toBeCloseTo(3);
    expect(distToPolyline(14, 5, line)).toBeCloseTo(4);
    expect(distToPolyline(-3, -4, line)).toBeCloseTo(5);
  });

  it('gives the nearest segment’s direction', () => {
    expect(segmentDegAt(5, 1, line)).toBeCloseTo(0);
    expect(segmentDegAt(11, 7, line)).toBeCloseTo(90);
  });
});

describe('drawSheetArt (Kalaghat)', () => {
  const art = drawSheetArt(KALAGHAT);
  const inside = (x: number, y: number, m = 0): boolean =>
    x >= m && x <= SHEET.width - m && y >= m && y <= SHEET.height - m;

  it('frames every place inside the sheet’s margin', () => {
    expect(art.places).toHaveLength(KALAGHAT.pois.length);
    for (const p of art.places) expect(inside(p.x, p.y, SHEET.marginU - 1)).toBe(true);
  });

  it('places the valley as the player sees it: the relay up, the haveli left of the dhaba', () => {
    const at = (id: string) => art.places.find((p) => p.id === id) ?? { x: 0, y: 0 };
    expect(at('poi:relay-station').y).toBeLessThan(at('poi:bazaar').y);
    expect(at('poi:dhaba').y).toBeGreaterThan(at('poi:bazaar').y);
    expect(at('poi:haveli').x).toBeLessThan(at('poi:dhaba').x);
  });

  it('draws the river and every road', () => {
    expect(art.river.length).toBeGreaterThan(100);
    expect(art.roads.map((r) => r.id)).toEqual(KALAGHAT.roads.map((r) => r.id));
    for (const r of art.roads) expect(r.d.startsWith('M')).toBe(true);
  });

  it('knows the bridge’s span from the road over it', () => {
    expect(art.roadDeg['poi:iron-bridge']).toBeTypeOf('number');
  });

  it('keeps its scatter on the page, off the places and off their lettering', () => {
    expect(art.pines.length).toBeGreaterThan(10);
    expect(art.oaks.length).toBeGreaterThan(10);
    expect(art.peaks.length).toBeGreaterThan(3);
    const scattered = [...art.oaks, ...art.peaks, ...art.pines];
    for (const [x, y] of scattered) {
      expect(inside(x, y)).toBe(true);
      for (const p of art.places) {
        if (p.id === 'poi:mandir') continue; // its grove stands close round it
        expect(Math.hypot(p.x - x, p.y - y)).toBeGreaterThan(30);
        for (const l of placeLabels(p.id))
          expect(inBoxes(x, y, [textBox(p.x, p.y, l)])).toBe(false);
      }
    }
  });

  it('is the same drawing every time', () => {
    const again = drawSheetArt(KALAGHAT);
    expect(again.river).toBe(art.river);
    expect(again.pines).toEqual(art.pines);
  });

  it('writes the river’s name beside it, nearly level', () => {
    expect(inside(art.riverLabel.x, art.riverLabel.y, SHEET.marginU)).toBe(true);
    expect(Math.abs(art.riverLabel.deg)).toBeLessThanOrEqual(25);
  });

  it('has a sheet placement for every place in the layout', () => {
    for (const p of KALAGHAT.pois) expect(SHEET_PLACES[p.id]).toBeDefined();
  });
});
