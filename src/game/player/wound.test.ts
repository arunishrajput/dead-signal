import { WOUND_TUNING as T } from '@content/tuning/wound';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import { createPlayerFx } from './player-fx';
import { createWound } from './wound';

describe('a wound (GDD §7.7)', () => {
  it('limps, slows stamina and shows for a minute, then heals', () => {
    const events = createGameEvents();
    const said: string[] = [];
    events.on('player:wounded', (e) => said.push(`wounded by ${e.by}`));
    events.on('player:healed', () => said.push('healed'));
    const fx = createPlayerFx();
    const w = createWound(fx, events, T);
    expect(w.wounded).toBe(false);
    w.wound('creature:pishach-1');
    expect(w.wounded).toBe(true);
    expect(fx).toMatchObject({ speedScale: T.limpScale, regenScale: T.regenScale, wound01: 1 });
    for (let i = 0; i < (T.durationS - 1) * 10; i++) w.step(0.1);
    expect(w.wounded).toBe(true);
    expect(fx.wound01).toBeGreaterThan(0);
    expect(fx.wound01).toBeLessThan(1);
    for (let i = 0; i < 20; i++) w.step(0.1);
    expect(w.wounded).toBe(false);
    expect(fx).toMatchObject({ speedScale: 1, regenScale: 1, wound01: 0 });
    expect(said).toEqual(['wounded by creature:pishach-1', 'healed']);
  });
});
