import { describe, expect, it } from 'vitest';
import { chudailSpares } from './spares';

describe('the Chudail spares', () => {
  const base = { kaminiPacified: false, chapter: 'n2', night1Spared: false };

  it('the first catch on Night 1, once (P18.7)', () => {
    expect(chudailSpares('chudail', { ...base, chapter: 'n1' })).toEqual({
      spare: true,
      spareNight1: true,
    });
    expect(chudailSpares('chudail', { ...base, chapter: 'n1', night1Spared: true }).spare).toBe(
      false,
    );
    expect(chudailSpares('chudail', base).spare).toBe(false);
  });

  it('every catch once Kamini is pacified (P17.1); never another kind', () => {
    expect(chudailSpares('chudail', { ...base, kaminiPacified: true })).toEqual({
      spare: true,
      spareNight1: false,
    });
    expect(chudailSpares('pishach', { ...base, chapter: 'n1' }).spare).toBe(false);
  });
});
