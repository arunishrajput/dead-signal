import { describe, expect, it } from 'vitest';
import type { StatsSource } from './player-stats.store';
import { INITIAL_PLAYER_STATS, sampleStats } from './player-stats.store';

const source = (patch: Partial<StatsSource> = {}): StatsSource => ({
  stamina: 100,
  staminaMax: 100,
  exhausted: false,
  charge: 1,
  torchOn: false,
  beamLevel: 0,
  ...patch,
});

describe('sampleStats', () => {
  it('reports nothing when no shown value changed', () => {
    expect(sampleStats(INITIAL_PLAYER_STATS, source())).toBeNull();
    // Sub-percent changes don't reach the UI.
    expect(sampleStats(INITIAL_PLAYER_STATS, source({ stamina: 99.6, charge: 0.996 }))).toBeNull();
  });

  it('rounds to whole percents and flags a flickering torch', () => {
    const next = sampleStats(
      INITIAL_PLAYER_STATS,
      source({ stamina: 41.4, exhausted: true, charge: 0.087, torchOn: true, beamLevel: 0.6 }),
    );
    expect(next).toEqual({
      staminaPct: 41,
      exhausted: true,
      batteryPct: 9,
      torchOn: true,
      torchFlickering: true,
    });
  });

  it('does not call a dead torch flickering', () => {
    const next = sampleStats(
      INITIAL_PLAYER_STATS,
      source({ torchOn: true, charge: 0, beamLevel: 0 }),
    );
    expect(next?.torchFlickering).toBe(false);
  });
});
