import { HIDING_TUNING } from '@content/tuning/hiding';
import type { HideSpotRef } from '@game/ai/creature';
import { createPlayerHabits } from '@game/ai/habits';
import { createGameEvents } from '@game/events';
import { createInteractableRegistry } from '@game/interaction/registry';
import { describe, expect, it } from 'vitest';
import { createHideSpots } from './hiding';

function rig() {
  const registry = createInteractableRegistry(8);
  const events = createGameEvents();
  const habits = createPlayerHabits();
  const placed: number[][] = [];
  const log: string[] = [];
  events.on('hide:entered', (e) => log.push(`in ${e.spotId} ${e.kind}`));
  events.on('hide:left', (e) => log.push(`out ${e.spotId}${e.pulled ? ' pulled' : ''}`));
  const spots = createHideSpots({
    registry,
    events,
    habits,
    tuning: HIDING_TUNING,
    place: (x, y, z, yawDeg) => placed.push([x, y, z, yawDeg]),
  });
  spots.addPoi('poi:bazaar', [
    { id: 'poi:bazaar/hide:almirah', kind: 'almirah', position: [10, 0, 0], yawDeg: -90 },
    { id: 'poi:bazaar/hide:charpai', kind: 'under-charpai', position: [2, 0, 0], yawDeg: 0 },
  ]);
  return { registry, habits, placed, log, spots };
}

describe('hide spots', () => {
  it('registers each spot as a hide interactable with its focus point', () => {
    const { registry } = rig();
    const almirah = registry.get('poi:bazaar/hide:almirah');
    expect(almirah?.kind).toBe('hide');
    expect(almirah?.verb()).toBe('hide');
    expect(almirah?.holdS()).toBe(HIDING_TUNING.enterS);
    expect(almirah?.point.y).toBeCloseTo(HIDING_TUNING.pointM.almirah);
  });

  it('gets in through the interaction, stands at the front facing it, and out again', () => {
    const { registry, habits, placed, log, spots } = rig();
    const almirah = registry.get('poi:bazaar/hide:almirah');
    almirah?.interact({ x: 9, y: 1.6, z: 0 });
    expect(spots.hidden?.id).toBe('poi:bazaar/hide:almirah');
    expect(habits.hidesUsed.almirah).toBe(1);
    // Yaw −90° turns its front (+z) toward −x: the player stands at x = 10 − 0.75, facing +x.
    const [x, , z, yawDeg] = placed[0] as number[];
    expect(x).toBeCloseTo(10 - HIDING_TUNING.frontM);
    expect(z).toBeCloseTo(0);
    expect(yawDeg).toBeCloseTo(-90);
    // Hidden: the other spot is out of focus; this one offers Leave, a press.
    expect(registry.get('poi:bazaar/hide:charpai')?.available()).toBe(false);
    expect(almirah?.verb()).toBe('leave');
    expect(almirah?.holdS()).toBe(0);
    almirah?.interact({ x: 9, y: 1.6, z: 0 });
    expect(spots.hidden).toBeNull();
    spots.enter('poi:bazaar/hide:charpai');
    spots.leave(true);
    expect(log).toEqual([
      'in poi:bazaar/hide:almirah almirah',
      'out poi:bazaar/hide:almirah',
      'in poi:bazaar/hide:charpai under-charpai',
      'out poi:bazaar/hide:charpai pulled',
    ]);
  });

  it('answers creatures nearest first, and forgets a POI (leaving a spot in it)', () => {
    const { registry, spots } = rig();
    const out: HideSpotRef[] = [];
    expect(spots.near(0, 0, 20, out)).toBe(2);
    expect(out.map((s) => s.kind)).toEqual(['under-charpai', 'almirah']);
    expect(spots.near(0, 0, 5, out)).toBe(1);
    spots.enter('poi:bazaar/hide:almirah');
    spots.removePoi('poi:bazaar');
    expect(spots.hidden).toBeNull();
    expect(spots.near(0, 0, 20, out)).toBe(0);
    expect(registry.get('poi:bazaar/hide:almirah')).toBeUndefined();
  });
});
