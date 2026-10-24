import { describe, expect, it, vi } from 'vitest';
import type { LogOptions } from './log';
import { createLog, formatEntry } from './log';

function quietConsole(): NonNullable<LogOptions['console']> {
  return { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('createLog', () => {
  it('records namespaced entries with their level and time', () => {
    let t = 1000;
    const log = createLog({ now: () => t, console: quietConsole() });
    log.logger('render').warn('fell back', { to: 'webgl' });
    t = 2000;
    log.logger('flags').info('parsed');
    expect(log.tail()).toEqual([
      { timeMs: 1000, level: 'warn', ns: 'render', message: 'fell back', data: { to: 'webgl' } },
      { timeMs: 2000, level: 'info', ns: 'flags', message: 'parsed', data: undefined },
    ]);
  });

  it('discards entries below the level', () => {
    const log = createLog({ level: 'warn', console: quietConsole() });
    const l = log.logger('x');
    l.debug('a');
    l.info('b');
    l.warn('c');
    l.error('d');
    expect(log.tail().map((e) => e.message)).toEqual(['c', 'd']);
  });

  it('keeps only the newest entries once the ring is full', () => {
    const log = createLog({ capacity: 3, console: quietConsole() });
    for (let i = 1; i <= 5; i++) log.write('info', 'x', `m${i}`);
    expect(log.tail().map((e) => e.message)).toEqual(['m3', 'm4', 'm5']);
    expect(log.tail(2).map((e) => e.message)).toEqual(['m4', 'm5']);
    expect(log.tail(0)).toEqual([]);
  });

  it('mirrors to the console at or above consoleLevel only', () => {
    const out = quietConsole();
    const log = createLog({ consoleLevel: 'warn', console: out });
    log.write('info', 'x', 'quiet');
    log.write('error', 'x', 'loud', 42);
    expect(out.info).not.toHaveBeenCalled();
    expect(out.error).toHaveBeenCalledWith('[x] loud', 42);
  });

  it('clear() empties the ring', () => {
    const log = createLog({ console: quietConsole() });
    log.write('info', 'x', 'a');
    log.clear();
    expect(log.tail()).toEqual([]);
    log.write('info', 'x', 'b');
    expect(log.tail().map((e) => e.message)).toEqual(['b']);
  });
});

describe('formatEntry', () => {
  it('formats time, level, namespace, message and detail', () => {
    const base = { timeMs: 12_345, level: 'warn' as const, ns: 'render', message: 'lost' };
    expect(formatEntry({ ...base, data: undefined })).toBe('12.345s WARN  [render] lost');
    expect(formatEntry({ ...base, data: new Error('gone') })).toBe(
      '12.345s WARN  [render] lost: gone',
    );
    expect(formatEntry({ ...base, data: { a: 1 } })).toBe('12.345s WARN  [render] lost: {"a":1}');
  });
});
