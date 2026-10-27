import { describe, expect, it, vi } from 'vitest';
import { FakeNode } from './fake-context';
import { createGate } from './gate';

describe('createGate', () => {
  it('attaches at once and detaches only after holding zero for holdS', () => {
    vi.useFakeTimers();
    const from = new FakeNode('from');
    const to = new FakeNode('to');
    const gate = createGate(from.asNode(), to.asNode(), 1);
    expect(gate.attached).toBe(false);
    gate.set(0.5);
    expect(from.connections).toEqual([to]);
    gate.set(0);
    vi.advanceTimersByTime(900);
    expect(gate.attached).toBe(true);
    // Back up before the hold ends: stays attached.
    gate.set(0.2);
    vi.advanceTimersByTime(2000);
    expect(gate.attached).toBe(true);
    gate.set(0);
    gate.set(0); // repeated zeros don't restart the hold
    vi.advanceTimersByTime(1000);
    expect(gate.attached).toBe(false);
    expect(from.connections).toEqual([]);
    gate.dispose();
    vi.useRealTimers();
  });
});
