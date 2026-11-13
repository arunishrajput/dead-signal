import { DEATH_SEQUENCES } from '@content/tuning/death';
import { describe, expect, it } from 'vitest';
import { createDeathPose, deathPoseAt } from './death-sequence';

const DEG = Math.PI / 180;
const D = DEATH_SEQUENCES.chudail as NonNullable<(typeof DEATH_SEQUENCES)['chudail']>;

describe('a death sequence (P14.8)', () => {
  it('snaps the view to the killer in its turn time, the shortest way round', () => {
    const p = createDeathPose();
    // Facing −z (0), the killer behind and to the left (170°): a 170° turn left.
    deathPoseAt({ ...D, shakeDeg: 0 }, D.turnS, 0, 0, 170 * DEG, 1, p);
    expect(p.yawRad / DEG).toBeCloseTo(170, 4);
    // Facing 170°, the killer at −170°: 20° the short way, not 340°.
    deathPoseAt({ ...D, shakeDeg: 0 }, D.turnS, 170 * DEG, 0, -170 * DEG, 1, p);
    expect(p.yawRad / DEG).toBeCloseTo(190, 4);
  });

  it('then tips, rolls and falls to the end pose, the dark rising to 1', () => {
    const p = createDeathPose();
    deathPoseAt({ ...D, shakeDeg: 0 }, D.durationS, 0, 0.3, 0, 1, p);
    expect(p.pitchRad / DEG).toBeCloseTo(D.pitchDeg, 4);
    expect(p.rollRad / DEG).toBeCloseTo(D.rollDeg, 4);
    expect(p.dropM).toBeCloseTo(D.dropM, 6);
    expect(p.dark).toBeCloseTo(1, 6);
    deathPoseAt({ ...D, shakeDeg: 0 }, D.turnS, 0, 0.3, 0, 1, p);
    // At the turn: level, not yet falling.
    expect(p.dropM).toBeCloseTo(0, 6);
    expect(p.pitchRad).toBeCloseTo(0, 6);
  });

  it('shakes hardest early and not at all at the end; with no killer, it stays facing', () => {
    const p = createDeathPose();
    let early = 0;
    for (let t = 0.05; t < 0.3; t += 0.01) {
      deathPoseAt(D, t, 1, 0, null, 3, p);
      early = Math.max(early, Math.abs(p.yawRad - 1));
    }
    expect(early).toBeGreaterThan(0.5 * D.shakeDeg * DEG);
    deathPoseAt(D, D.durationS, 1, 0, null, 3, p);
    expect(p.yawRad).toBeCloseTo(1, 9);
  });

  it('has one per killer that kills', () => {
    for (const cause of ['chudail', 'pishach', 'nishi']) {
      const def = DEATH_SEQUENCES[cause];
      expect(def).toBeDefined();
      expect(def?.turnS).toBeLessThan(def?.durationS ?? 0);
    }
  });
});
