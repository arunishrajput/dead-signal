import { GREYBOX } from '@content/levels/greybox';
import { describe, expect, it } from 'vitest';
import { resolveLevel } from './levels';

describe('resolveLevel', () => {
  it('defaults to the greybox without a flag', () => {
    expect(resolveLevel(undefined)).toEqual({ level: GREYBOX, warning: null });
  });

  it('accepts the short name and the full id', () => {
    expect(resolveLevel('greybox').level).toBe(GREYBOX);
    expect(resolveLevel('level:greybox').level).toBe(GREYBOX);
  });

  it('falls back to the default with a warning for unknown levels', () => {
    const resolved = resolveLevel('moon-base');
    expect(resolved.level).toBe(GREYBOX);
    expect(resolved.warning).toContain('moon-base');
  });
});
