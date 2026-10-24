import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createEventBus } from './events';

type TestEvents = {
  'door:opened': { readonly id: string; readonly slam: boolean };
  'time:hour': { readonly hour: number };
};

describe('createEventBus', () => {
  it('delivers typed payloads to listeners of that type only', () => {
    const bus = createEventBus<TestEvents>();
    const doors: TestEvents['door:opened'][] = [];
    const hours: number[] = [];
    bus.on('door:opened', (e) => doors.push(e));
    bus.on('time:hour', (e) => {
      expectTypeOf(e).toEqualTypeOf<TestEvents['time:hour']>();
      hours.push(e.hour);
    });
    bus.emit('door:opened', { id: 'door-1', slam: true });
    bus.emit('time:hour', { hour: 23 });
    expect(doors).toEqual([{ id: 'door-1', slam: true }]);
    expect(hours).toEqual([23]);
  });

  it('calls listeners in subscription order', () => {
    const bus = createEventBus<TestEvents>();
    const order: string[] = [];
    bus.on('time:hour', () => order.push('a'));
    bus.on('time:hour', () => order.push('b'));
    bus.emit('time:hour', { hour: 1 });
    expect(order).toEqual(['a', 'b']);
  });

  it('unsubscribes, and a second unsubscribe is a no-op', () => {
    const bus = createEventBus<TestEvents>();
    const fn = vi.fn();
    const off = bus.on('time:hour', fn);
    bus.on('time:hour', () => {});
    off();
    off();
    bus.emit('time:hour', { hour: 2 });
    expect(fn).not.toHaveBeenCalled();
    expect(bus.listenerCount('time:hour')).toBe(1);
  });

  it('defers listeners added during an emit to the next emit', () => {
    const bus = createEventBus<TestEvents>();
    const late = vi.fn();
    bus.on('time:hour', () => {
      if (bus.listenerCount('time:hour') === 1) bus.on('time:hour', late);
    });
    bus.emit('time:hour', { hour: 1 });
    expect(late).not.toHaveBeenCalled();
    bus.emit('time:hour', { hour: 2 });
    expect(late).toHaveBeenCalledOnce();
  });

  it('skips a listener removed by an earlier listener in the same emit', () => {
    const bus = createEventBus<TestEvents>();
    const second = vi.fn();
    let offSecond = (): void => {};
    bus.on('time:hour', () => offSecond());
    offSecond = bus.on('time:hour', second);
    bus.emit('time:hour', { hour: 1 });
    expect(second).not.toHaveBeenCalled();
  });

  it('supports nested emits of other events', () => {
    const bus = createEventBus<TestEvents>();
    const log: string[] = [];
    bus.on('door:opened', () => {
      log.push('door');
      bus.emit('time:hour', { hour: 3 });
      log.push('door-after');
    });
    bus.on('time:hour', () => log.push('hour'));
    bus.emit('door:opened', { id: 'd', slam: false });
    expect(log).toEqual(['door', 'hour', 'door-after']);
  });

  it('isolates a throwing listener and reports it', () => {
    const onListenerError = vi.fn();
    const bus = createEventBus<TestEvents>({ onListenerError });
    const after = vi.fn();
    bus.on('time:hour', () => {
      throw new Error('boom');
    });
    bus.on('time:hour', after);
    bus.emit('time:hour', { hour: 4 });
    expect(after).toHaveBeenCalledOnce();
    expect(onListenerError).toHaveBeenCalledWith('time:hour', expect.any(Error));
  });

  it('drops runaway recursive emits instead of overflowing the stack', () => {
    const bus = createEventBus<TestEvents>({ maxDepth: 5, onListenerError: vi.fn() });
    let calls = 0;
    bus.on('time:hour', (e) => {
      calls++;
      bus.emit('time:hour', { hour: e.hour + 1 });
    });
    bus.emit('time:hour', { hour: 0 });
    expect(calls).toBe(5);
    // The depth counter recovers: the next emit runs normally again.
    calls = 0;
    bus.emit('time:hour', { hour: 0 });
    expect(calls).toBe(5);
  });

  it('clear() removes every listener', () => {
    const bus = createEventBus<TestEvents>();
    const fn = vi.fn();
    bus.on('time:hour', fn);
    bus.on('door:opened', fn);
    bus.clear();
    bus.emit('time:hour', { hour: 1 });
    expect(fn).not.toHaveBeenCalled();
    expect(bus.listenerCount('door:opened')).toBe(0);
  });
});
