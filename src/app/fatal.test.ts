import { describe, expect, it } from 'vitest';
import { createFatalStore, describeError } from './fatal';

describe('describeError', () => {
  it('handles errors, strings and arbitrary values', () => {
    const error = new Error('boom');
    expect(describeError(error)).toEqual({ message: 'boom', stack: error.stack });
    expect(describeError('plain')).toEqual({ message: 'plain', stack: undefined });
    expect(describeError({ code: 7 }).message).toBe('{"code":7}');
    expect(describeError(undefined).message).toBe('undefined');
  });
});

describe('fatal store', () => {
  it('keeps the first fatal error and ignores later ones', () => {
    const store = createFatalStore();
    expect(store.getState().fatal).toBeNull();
    store.getState().report(new Error('first'), 'render');
    store.getState().report(new Error('second'), 'system');
    expect(store.getState().fatal).toMatchObject({ source: 'render', message: 'first' });
  });
});
