import { GENERATOR_TUNING } from '@content/tuning/generator';
import { describe, expect, it } from 'vitest';
import { crank, createCranking, startCranking, tickCranking } from './generator';

const T = GENERATOR_TUNING;

describe('cranking the generator (P17.4)', () => {
  it('coughs on a beat; three cranks just after coughs catch it', () => {
    const c = createCranking();
    startCranking(c, 0, T);
    let caught = false;
    for (let i = 1; i <= 3; i++) {
      const cough = i * T.coughEveryS;
      expect(tickCranking(c, cough - 0.01, T)).toBeNull();
      expect(tickCranking(c, cough, T)).toBe('cough');
      const r = crank(c, cough + 0.2, T);
      if (r === 'caught') caught = true;
      else expect(r).toBe('hit');
    }
    expect(caught).toBe(true);
    expect(c.on).toBe(false);
  });

  it('counts one crank per cough; a crank off the beat starts again', () => {
    const c = createCranking();
    startCranking(c, 0, T);
    tickCranking(c, T.coughEveryS, T);
    expect(crank(c, T.coughEveryS + 0.1, T)).toBe('hit');
    expect(crank(c, T.coughEveryS + 0.2, T)).toBe('miss');
    expect(c.hits).toBe(0);
    tickCranking(c, 2 * T.coughEveryS, T);
    expect(crank(c, 2 * T.coughEveryS + T.windowS + 0.05, T)).toBe('miss');
  });

  it('runs down when left alone', () => {
    const c = createCranking();
    startCranking(c, 0, T);
    expect(tickCranking(c, T.giveUpS + 0.1, T)).toBe('stopped');
    expect(c.on).toBe(false);
  });
});
