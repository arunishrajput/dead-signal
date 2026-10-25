import { describe, expect, it } from 'vitest';
import { createRingField } from './ring-field';

/** A sampler that records its calls and writes (ix, iz) into the two channels. */
function recording() {
  const calls: [number, number][] = [];
  const sample = (ix: number, iz: number, out: Float32Array, offset: number): void => {
    calls.push([ix, iz]);
    out[offset] = ix;
    out[offset + 1] = iz;
  };
  return { calls, sample };
}

const slot = (i: number, size: number): number => ((i % size) + size) % size;
/** The two channels stored for integer metre (ix, iz). */
const read = (data: Float32Array, size: number, ix: number, iz: number): [number, number] => {
  const s = (slot(iz, size) * size + slot(ix, size)) * 2;
  return [data[s] ?? Number.NaN, data[s + 1] ?? Number.NaN];
};

describe('createRingField', () => {
  it('fills the window round the point, each metre in its toroidal slot', () => {
    const { calls, sample } = recording();
    const field = createRingField(8, 2, sample);
    expect(field.update(-3.5, 10.2, 1000)).toBe(true);
    expect(calls).toHaveLength(64);
    expect(field.pending).toBe(0);
    // The window is [floor(x) − 4, floor(x) + 4) on each axis.
    for (let iz = 6; iz < 14; iz++) {
      for (let ix = -8; ix < 0; ix++) expect(read(field.data, 8, ix, iz)).toEqual([ix, iz]);
    }
  });

  it('refills only the metres that came into the window', () => {
    const { calls, sample } = recording();
    const field = createRingField(8, 2, sample);
    field.update(0, 0, 1000);
    calls.length = 0;
    // One metre east: a new column of 8; one north too: a new row, 15 new metres in all.
    field.update(1, 1, 1000);
    expect(calls).toHaveLength(15);
    expect(calls.every(([ix, iz]) => ix === 4 || iz === 4)).toBe(true);
    // Standing still costs nothing.
    calls.length = 0;
    expect(field.update(1.9, 1.9, 1000)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('spreads a refill over frames, nearest first, with cleared values meanwhile', () => {
    const { calls, sample } = recording();
    const field = createRingField(16, 2, sample, [-1, -1]);
    field.update(100, 100, 10);
    expect(field.pending).toBe(256 - 10);
    // The first ten are the nearest the centre (100, 100).
    for (const [ix, iz] of calls) expect(Math.hypot(ix - 100, iz - 100)).toBeLessThan(2.3);
    // A slot not refilled yet reads as cleared, never as another metre's sample.
    expect(read(field.data, 16, 93, 93)).toEqual([-1, -1]);
    let frames = 1;
    while (field.pending > 0) {
      field.update(100, 100, 10);
      frames++;
    }
    expect(frames).toBe(26);
    expect(read(field.data, 16, 93, 93)).toEqual([93, 93]);
  });

  it('a teleport mid-refill restarts from the new centre and leaves nothing stale', () => {
    const { sample } = recording();
    const field = createRingField(16, 2, sample, [-1, -1]);
    field.update(0, 0, 50);
    field.update(500, -300, 30);
    expect(field.pending).toBe(256 - 30);
    while (field.pending > 0) field.update(500, -300, 64);
    for (let iz = -308; iz < -292; iz++) {
      for (let ix = 492; ix < 508; ix++) expect(read(field.data, 16, ix, iz)).toEqual([ix, iz]);
    }
  });

  it('a slot still waiting when the window moves back is still refilled', () => {
    const { sample } = recording();
    const field = createRingField(8, 2, sample, [-1, -1]);
    field.update(0, 0, 0);
    expect(field.pending).toBe(64);
    field.update(1, 0, 0);
    field.update(0, 0, 0);
    expect(field.pending).toBe(64);
    while (field.pending > 0) field.update(0, 0, 7);
    expect(read(field.data, 8, -4, -4)).toEqual([-4, -4]);
  });

  it('invalidate refills everything', () => {
    const { calls, sample } = recording();
    const field = createRingField(4, 2, sample);
    field.update(0, 0, 100);
    field.invalidate();
    calls.length = 0;
    field.update(0, 0, 100);
    expect(calls).toHaveLength(16);
  });
});
