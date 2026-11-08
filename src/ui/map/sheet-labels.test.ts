import { en } from '@content/strings/en';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it } from 'vitest';
import { inBoxes, LABEL_FONT_U, mapSummary, placeLabels, textBox } from './sheet-labels';

describe('placeLabels', () => {
  it('gives Bhola’s places his ink and the player’s gloss under it', () => {
    const [ink, gloss, extra] = placeLabels('poi:dhaba');
    expect(ink?.text).toBe(en.map.places['poi:dhaba']?.ink);
    expect(ink?.fontU).toBe(LABEL_FONT_U.ink);
    expect(gloss?.text).toBe(en.map.places['poi:dhaba']?.pencil);
    expect(gloss?.dy ?? 0).toBeGreaterThan(ink?.dy ?? 0);
    expect(extra).toBeUndefined();
  });

  it('gives the rest a single pencilled name', () => {
    const lines = placeLabels('poi:haveli');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.fontU).toBe(LABEL_FONT_U.pencil);
  });

  it('has words for every place in the layout, and nothing for an unknown one', () => {
    for (const p of KALAGHAT.pois) expect(placeLabels(p.id).length).toBeGreaterThan(0);
    expect(placeLabels('poi:nowhere')).toEqual([]);
  });
});

describe('mapSummary', () => {
  const places = [{ id: 'poi:dhaba' }, { id: 'poi:bazaar' }, { id: 'poi:haveli' }];

  it('counts the sheet’s places found and says where you are by a known one', () => {
    const s = mapSummary(places, ['poi:dhaba', 'poi:elsewhere'], 'poi:dhaba');
    expect(s).toContain('1 of 3 places found');
    expect(s).toContain(en.map.places['poi:dhaba']?.name ?? '?');
  });

  it('says you can’t tell where you are away from a known place', () => {
    expect(mapSummary(places, [], null)).toContain(en.map.lost);
    expect(mapSummary(places, [], null)).toContain('0 of 3');
  });
});

describe('textBox', () => {
  const line = { dx: 10, dy: 0, text: 'abcd', fontU: 20 } as const;

  it('runs right of a start anchor, centres a middle one, ends at an end one', () => {
    const start = textBox(100, 50, { ...line, anchor: 'start' }, 0);
    const middle = textBox(100, 50, { ...line, anchor: 'middle' }, 0);
    const end = textBox(100, 50, { ...line, anchor: 'end' }, 0);
    expect(start.x0).toBeCloseTo(110);
    expect((middle.x0 + middle.x1) / 2).toBeCloseTo(110);
    expect(end.x1).toBeCloseTo(110);
    expect(start.y0).toBeLessThan(50);
    expect(start.y1).toBeGreaterThan(50);
  });

  it('is what inBoxes tests against', () => {
    const box = textBox(0, 0, { ...line, anchor: 'start' });
    expect(inBoxes(20, -5, [box])).toBe(true);
    expect(inBoxes(-40, -5, [box])).toBe(false);
  });
});
