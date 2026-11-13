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
  const noises: number[] = [];
  events.on('noise:emitted', (e) => noises.push(e.radius));
  const breath: string[] = [];
  events.on('hide:breath', (e) => breath.push(e.gasped ? 'gasp' : e.holding ? 'hold' : 'breathe'));
  let bpm = 80;
  const spots = createHideSpots({
    registry,
    events,
    habits,
    tuning: HIDING_TUNING,
    place: (x, y, z, yawDeg) => placed.push([x, y, z, yawDeg]),
    bpm: () => bpm,
  });
  spots.addPoi('poi:bazaar', [
    { id: 'poi:bazaar/hide:almirah', kind: 'almirah', position: [10, 0, 0], yawDeg: -90 },
    { id: 'poi:bazaar/hide:charpai', kind: 'under-charpai', position: [2, 0, 0], yawDeg: 0 },
    { id: 'poi:bazaar/hide:tank', kind: 'water-tank', position: [-20, 0, 0], yawDeg: 180 },
  ]);
  const setBpm = (b: number): void => {
    bpm = b;
  };
  return { registry, habits, placed, log, spots, noises, breath, setBpm };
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
    expect(x).toBeCloseTo(10 - HIDING_TUNING.frontM.almirah);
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
    expect(spots.near(0, 0, 20, out)).toBe(3);
    expect(out.map((s) => s.kind)).toEqual(['under-charpai', 'almirah', 'water-tank']);
    expect(spots.near(0, 0, 5, out)).toBe(1);
    spots.enter('poi:bazaar/hide:almirah');
    spots.removePoi('poi:bazaar');
    expect(spots.hidden).toBeNull();
    expect(spots.near(0, 0, 20, out)).toBe(0);
    expect(registry.get('poi:bazaar/hide:almirah')).toBeUndefined();
  });

  it('sees from inside an almirah looking out, and from behind a tank looking at it', () => {
    const { spots } = rig();
    const H = HIDING_TUNING;
    spots.enter('poi:bazaar/hide:almirah');
    // Front at x = 9.25 (yaw −90): inside is 0.75 m toward the spot, facing out (−x, yaw 90°).
    expect(spots.view.active).toBe(true);
    expect(spots.view.eyeX).toBeCloseTo(10 - H.frontM.almirah + H.view.almirah.inM);
    expect(spots.view.eyeY).toBeCloseTo(H.view.almirah.eyeM);
    expect((spots.view.yawRad * 180) / Math.PI).toBeCloseTo(90);
    expect(spots.view.shade).toBe(H.view.almirah.shade);
    spots.leave();
    expect(spots.view.active).toBe(false);
    spots.enter('poi:bazaar/hide:tank');
    // Behind the tank (front at x = −20, z = −1.05 for yaw 180), crouched, facing the tank (+z).
    expect(spots.view.eyeZ).toBeCloseTo(-H.frontM['water-tank']);
    expect(spots.view.eyeY).toBeCloseTo(H.view['water-tank'].eyeM);
    expect(Math.abs(spots.view.yawRad)).toBeCloseTo(Math.PI);
  });

  it('peeks: the dark opens and the player is exposed; leaning back hides them again', () => {
    const { spots } = rig();
    spots.enter('poi:bazaar/hide:almirah');
    const shut = spots.view.shade;
    for (let i = 0; i < 30; i++) spots.step(1 / 30, { peek: 1, holdBreath: false });
    expect(spots.view.peek).toBeGreaterThan(0.9);
    expect(spots.view.exposed).toBe(true);
    expect(spots.view.shade).toBeLessThan(shut);
    for (let i = 0; i < 30; i++) spots.step(1 / 30, { peek: 0, holdBreath: false });
    expect(spots.view.exposed).toBe(false);
    expect(spots.view.shade).toBeCloseTo(shut, 1);
  });

  it('breathes audibly close by, louder with a racing heart; held breath is silent', () => {
    const { spots, noises, setBpm } = rig();
    spots.enter('poi:bazaar/hide:charpai');
    for (let i = 0; i < 60; i++) spots.step(1 / 30, { peek: 0, holdBreath: false });
    const B = HIDING_TUNING.breath;
    expect(noises.length).toBe(2 * B.pulseHz);
    expect(new Set(noises)).toEqual(new Set([B.breathM]));
    setBpm(150);
    noises.length = 0;
    for (let i = 0; i < 30; i++) spots.step(1 / 30, { peek: 0, holdBreath: false });
    expect(new Set(noises)).toEqual(new Set([B.breathFastM]));
    noises.length = 0;
    for (let i = 0; i < 60; i++) spots.step(1 / 30, { peek: 0, holdBreath: true });
    expect(noises).toEqual([]);
  });

  it('gasps after 8 s of held breath, heard 6 m off, and can’t hold again for 6 s', () => {
    const { spots, noises, breath } = rig();
    const B = HIDING_TUNING.breath;
    spots.enter('poi:bazaar/hide:almirah');
    for (let i = 0; i < (B.holdS + 0.5) * 30; i++)
      spots.step(1 / 30, { peek: 0, holdBreath: true });
    expect(noises).toContain(B.gaspM);
    expect(breath).toEqual(['hold', 'gasp']);
    expect(spots.view.recoverS).toBeGreaterThan(B.recoverS - 1);
    // Still holding the key while recovering: no hold yet.
    for (let i = 0; i < 30; i++) spots.step(1 / 30, { peek: 0, holdBreath: true });
    expect(spots.view.holding).toBe(false);
    for (let i = 0; i < B.recoverS * 30; i++) spots.step(1 / 30, { peek: 0, holdBreath: true });
    expect(spots.view.holding).toBe(true);
  });
});
