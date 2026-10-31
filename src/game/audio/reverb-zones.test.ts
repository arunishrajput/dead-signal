import { REVERB } from '@content/audio/reverb';
import { createAmbientVolumes } from '@game/atmosphere/ambient-volumes';
import { describe, expect, it } from 'vitest';
import { createZoneWeights } from './ambience-zones';
import { boxWeight, chooseSpace, isReverbSpace, roomSpace } from './reverb-zones';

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

describe('rooms (P10.5)', () => {
  const p = (x: number, y: number, z: number) => ({ x, y, z });
  const room = {
    min: [0, 0, 0],
    max: [6, 3, 5],
    ambient: 0.1,
    environment: 0.1,
    fadeM: 1,
  } as const;

  it('reads the space of the room the point is past half the fade of', () => {
    const ambient = createAmbientVolumes();
    ambient.add({ ...room, reverb: 'hall' });
    expect(roomSpace(ambient, p(3, 1.5, 2.5))).toBe('hall');
    // 0.4 m inside the wall: under half the fade.
    expect(roomSpace(ambient, p(0.4, 1.5, 2.5))).toBeNull();
    expect(roomSpace(ambient, p(-2, 1.5, 2.5))).toBeNull();
  });

  it('ignores a volume without a space or with an unknown one', () => {
    const ambient = createAmbientVolumes();
    ambient.add(room);
    expect(roomSpace(ambient, p(3, 1.5, 2.5))).toBeNull();
    ambient.add({ ...room, min: [10, 0, 0], max: [16, 3, 5], reverb: 'cathedral' });
    expect(roomSpace(ambient, p(13, 1.5, 2.5))).toBeNull();
    expect(isReverbSpace('stepwell')).toBe(true);
    expect(isReverbSpace('cathedral')).toBe(false);
  });

  it('prefers the room’s space over the generic interior, and the level’s volumes over both', () => {
    const w = createZoneWeights();
    w.interior = 1;
    expect(chooseSpace(p(0, 0, 0), [], w, 'room', REVERB, 'hall')).toBe('hall');
    expect(chooseSpace(p(0, 0, 0), [], w, 'room', REVERB, null)).toBe('room');
    expect(chooseSpace(p(17.2, 1.5, -7.2), [ROOM], w, 'valley', REVERB, 'hall')).toBe('room');
  });
});
