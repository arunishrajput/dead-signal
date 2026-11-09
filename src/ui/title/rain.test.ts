import { describe, expect, it } from 'vitest';
import type { RainSim } from './rain';
import {
  createRainSim,
  RAIN_TUNING,
  rainCounts,
  runnerSpeed,
  seededRandom,
  stepRain,
} from './rain';

const run = (sim: RainSim, seconds: number, dt = 1 / 60): void => {
  for (let t = 0; t < seconds; t += dt) stepRain(sim, dt);
};

const onGlass = (sim: RainSim): number[] =>
  Array.from(sim.runner.wait.keys()).filter((j) => (sim.runner.wait[j] ?? 1) <= 0);

describe('rainCounts', () => {
  it('scales with the pane and stops at the caps', () => {
    const small = rainCounts(800, 500);
    const big = rainCounts(1600, 1000);
    expect(big.beads).toBeGreaterThan(small.beads);
    expect(rainCounts(10_000, 10_000)).toEqual(RAIN_TUNING.max);
    expect(rainCounts(10, 10).runners).toBe(1);
  });
});

describe('createRainSim', () => {
  it('starts wet: beads on the glass, runners waiting their turn', () => {
    const sim = createRainSim(1600, 900, 7);
    expect(sim.bead.x.length).toBeGreaterThan(100);
    for (let i = 0; i < sim.bead.x.length; i++) {
      expect(sim.bead.wait[i]).toBe(0);
      expect(sim.bead.x[i]).toBeGreaterThanOrEqual(0);
      expect(sim.bead.x[i]).toBeLessThanOrEqual(1600);
      expect(sim.bead.r[i]).toBeGreaterThanOrEqual(RAIN_TUNING.bead.minR - 1e-6);
      expect(sim.bead.r[i]).toBeLessThanOrEqual(RAIN_TUNING.bead.maxR + 1e-6);
    }
    expect(onGlass(sim)).toEqual([]);
  });

  it('is deterministic for a seed', () => {
    const a = createRainSim(1200, 700, 42);
    const b = createRainSim(1200, 700, 42);
    run(a, 3);
    run(b, 3);
    expect(Array.from(a.runner.y)).toEqual(Array.from(b.runner.y));
    expect(Array.from(a.bead.x)).toEqual(Array.from(b.bead.x));
  });
});

describe('stepRain', () => {
  it('lets runners slide down the glass', () => {
    const sim = createRainSim(1200, 700, 3);
    run(sim, 6);
    const sliding = onGlass(sim);
    expect(sliding.length).toBeGreaterThan(0);
    // Some runner has moved down from where it started (y 0–70% of the pane) and left a trail.
    const moved = sliding.some((j) => (sim.runner.trailCount[j] ?? 0) > 1);
    expect(moved).toBe(true);
  });

  it('gathers beads into a runner, which grows and takes them off the glass', () => {
    const sim = createRainSim(400, 400, 9);
    // One runner, falling straight through a bead placed under it.
    sim.runner.wait.fill(10);
    sim.runner.wait[0] = 0;
    sim.runner.x[0] = 200;
    sim.runner.y[0] = 100;
    sim.runner.r[0] = 3;
    sim.runner.vy[0] = 200;
    sim.runner.target[0] = 200;
    sim.runner.hold[0] = 10;
    sim.runner.drift[0] = 0;
    sim.bead.wait.fill(1);
    sim.bead.wait[0] = 0;
    sim.bead.x[0] = 200;
    sim.bead.y[0] = 130;
    sim.bead.r[0] = 2;
    for (let i = 0; i < 20; i++) stepRain(sim, 1 / 60);
    expect(sim.bead.wait[0]).toBeGreaterThan(0);
    expect(sim.runner.r[0]).toBeGreaterThan(3);
  });

  it('sends a runner that left the bottom back to wait for a new start', () => {
    const sim = createRainSim(400, 300, 5);
    sim.runner.wait.fill(10);
    sim.runner.wait[0] = 0;
    sim.runner.y[0] = 299;
    sim.runner.r[0] = 3;
    sim.runner.vy[0] = 300;
    sim.runner.target[0] = 300;
    sim.runner.hold[0] = 10;
    for (let i = 0; i < 10; i++) stepRain(sim, 1 / 60);
    expect(sim.runner.wait[0]).toBeGreaterThan(0);
  });

  it('never moves water further than the clamp in one long frame', () => {
    const sim = createRainSim(800, 600, 11);
    const before = Array.from(sim.streak.y);
    stepRain(sim, 5);
    const maxStep = RAIN_TUNING.streak.speedPxS[1] * RAIN_TUNING.maxDtS;
    for (let k = 0; k < before.length; k++) {
      const moved = (sim.streak.y[k] ?? 0) - (before[k] ?? 0);
      // Either it fell at most one clamped step, or it wrapped back above the pane.
      expect(moved <= maxStep + 1e-3 || (sim.streak.y[k] ?? 0) <= 0).toBe(true);
    }
  });

  it('keeps the streaks falling through the pane', () => {
    const sim = createRainSim(800, 600, 13);
    run(sim, 4);
    for (let k = 0; k < sim.streak.y.length; k++) {
      expect(sim.streak.y[k]).toBeGreaterThan(-600);
      expect((sim.streak.y[k] ?? 0) - (sim.streak.len[k] ?? 0)).toBeLessThanOrEqual(600);
    }
  });
});

describe('runnerSpeed', () => {
  it('lets bigger drops slide faster', () => {
    expect(runnerSpeed(6)).toBeGreaterThan(runnerSpeed(3));
    expect(runnerSpeed(0)).toBe(RAIN_TUNING.runner.speedPxS[0]);
    expect(runnerSpeed(100)).toBe(RAIN_TUNING.runner.speedPxS[1]);
  });
});

describe('seededRandom', () => {
  it('gives numbers in [0, 1) and repeats for a seed', () => {
    const a = seededRandom(1);
    const b = seededRandom(1);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
