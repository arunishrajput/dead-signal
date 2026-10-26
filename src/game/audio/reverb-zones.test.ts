import { REVERB } from '@content/audio/reverb';
import { describe, expect, it } from 'vitest';
import { createZoneWeights } from './ambience-zones';
import { boxWeight, chooseSpace } from './reverb-zones';

const ROOM = REVERB.volumes['level:greybox']?.[0];
if (!ROOM) throw new Error('no greybox room volume');

describe('boxWeight', () => {
  it('is 0 outside, rising through the fade, 1 deep inside', () => {
    expect(boxWeight(ROOM, { x: 10, y: 1, z: -7 })).toBe(0);
    expect(boxWeight(ROOM, { x: 14.35, y: 1, z: -7 })).toBeCloseTo(0.5);
    expect(boxWeight(ROOM, { x: 17.2, y: 1.5, z: -7.2 })).toBe(1);
  });
});

describe('chooseSpace', () => {
  const p = (x: number, y: number, z: number) => ({ x, y, z });

  it('picks an enclosed volume’s space once past half its fade', () => {
    const w = createZoneWeights();
    w.meadow = 1;
    expect(chooseSpace(p(17.2, 1.5, -7.2), [ROOM], w, 'valley', REVERB)).toBe('room');
    expect(chooseSpace(p(14.2, 1.5, -7.2), [ROOM], w, 'valley', REVERB)).toBe('valley');
  });

  it('falls back to open with no zones, else the zones’ space', () => {
    const none = createZoneWeights();
    expect(chooseSpace(p(0, 0, 0), [], none, 'room', REVERB)).toBe('open');
    const forest = createZoneWeights();
    forest.forest = 0.7;
    forest.grove = 0.3;
    expect(chooseSpace(p(0, 0, 0), [], forest, 'open', REVERB)).toBe('forest');
  });

  it('holds the current outdoor space until another leads by the margin', () => {
    const w = createZoneWeights();
    w.forest = 0.46;
    w.meadow = 0.54;
    // Valley (meadow) leads by 0.08 < 0.1: keep the forest.
    expect(chooseSpace(p(0, 0, 0), [], w, 'forest', REVERB)).toBe('forest');
    w.forest = 0.4;
    w.meadow = 0.6;
    expect(chooseSpace(p(0, 0, 0), [], w, 'forest', REVERB)).toBe('valley');
  });

  it('hears an interior (ambient volume) as a room', () => {
    const w = createZoneWeights();
    w.interior = 1;
    expect(chooseSpace(p(0, 0, 0), [], w, 'valley', REVERB)).toBe('room');
  });
});
