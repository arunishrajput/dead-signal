import { MUSIC } from '@content/audio/music';
import { describe, expect, it } from 'vitest';
import { autoState, dreadDetune } from './music';

describe('autoState', () => {
  it('brings dread in at onFear and holds it until below offFear', () => {
    const { onFear, offFear } = MUSIC.dread;
    expect(autoState(0, 'silence')).toBe('silence');
    expect(autoState(onFear, 'silence')).toBe('dread');
    expect(autoState((onFear + offFear) / 2, 'dread')).toBe('dread');
    expect(autoState((onFear + offFear) / 2, 'silence')).toBe('silence');
    expect(autoState(offFear - 0.01, 'dread')).toBe('silence');
  });

  it('leaves a lullaby only for dread', () => {
    expect(autoState(0.1, 'lullaby')).toBe('silence');
  });
});

describe('dreadDetune', () => {
  it('is in tune at low fear and fully sour near panic', () => {
    expect(dreadDetune(0.2)).toBe(0);
    expect(dreadDetune(1)).toBe(1);
    expect(dreadDetune(0.675)).toBeCloseTo(0.5, 1);
  });
});
