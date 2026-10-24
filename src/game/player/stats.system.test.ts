import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { PLAYER_TUNING } from '@content/tuning/player';
import { createScheduler } from '@engine/core/scheduler';
import { createPlayerStatsStore } from '@game/stores/player-stats.store';
import { describe, expect, it } from 'vitest';
import { createFlashlight } from './flashlight';
import { createPlayerSim } from './player-sim';
import { createStatsSystem } from './stats.system';

/** Store writes during `seconds` of frames at `hz`, with stamina draining every frame. */
function publishes(hz: number, seconds: number, draining: boolean): number {
  const scheduler = createScheduler();
  const sim = createPlayerSim(PLAYER_TUNING);
  const flashlight = createFlashlight(FLASHLIGHT_TUNING);
  const store = createPlayerStatsStore();
  let writes = 0;
  store.subscribe(() => {
    writes += 1;
  });
  scheduler.register({
    id: 'test.sprint',
    phase: 'update',
    enabled: true,
    update: (_, dt) => {
      if (draining) sim.stamina.value = Math.max(0, sim.stamina.value - 14 * dt);
    },
  });
  scheduler.register(createStatsSystem({ sim, flashlight, store, tuning: PLAYER_TUNING }));
  for (let i = 0; i < hz * seconds; i++) scheduler.frame(1 / hz);
  return writes;
}

describe('player stats publishing', () => {
  it('writes at most 10 times a second while values change, at any frame rate', () => {
    for (const hz of [30, 60, 144]) {
      const writes = publishes(hz, 3, true);
      expect(writes, `${hz} Hz`).toBeLessThanOrEqual(31);
      expect(writes, `${hz} Hz`).toBeGreaterThanOrEqual(25);
    }
  });

  it('does not write at all while nothing changes', () => {
    expect(publishes(60, 3, false)).toBe(0);
  });
});
