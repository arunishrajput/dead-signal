// The real controller system against the real greybox colliders in a headless Rapier world (the
// same 0.19.2 build @react-three/rapier uses). Covers BUILD_PLAN P2.3's greybox acceptance tests.
import { beforeAll, describe, expect, it } from 'vitest';
import type { HeadlessRig } from './headless-rig';
import { createHeadlessRig, FIXED_DT as DT, initRapier } from './headless-rig';

const rig = (at: string | readonly [number, number, number], yawDeg = 0): HeadlessRig =>
  createHeadlessRig(at, yawDeg);

beforeAll(initRapier);

describe('player controller in the greybox', () => {
  it('stands on flat ground at walk speed and stops', () => {
    const { sim, run } = rig('spawn');
    expect(sim.grounded).toBe(true);
    run(1, { forward: 1 });
    expect(Math.hypot(sim.velocity.x, sim.velocity.y)).toBeCloseTo(1.6);
    run(1, {});
    expect(Math.hypot(sim.velocity.x, sim.velocity.y)).toBe(0);
    expect(sim.feet.y).toBeLessThan(0.05);
  });

  it('walks and sprints on flat ground without hiccups', () => {
    // Regression: a downward probe in grounded moves made Rapier's KCC pop 1–10 mm and lose up to
    // 15% of a step's distance a few times a second (ARCHITECTURE §12).
    for (const sprint of [false, true]) {
      const { sim, run } = rig('laneStart', -90);
      run(1.5, { forward: 1, sprint });
      const speed = sprint ? 5.2 : 1.6;
      let lastX = sim.feet.x;
      let lastY = sim.feet.y;
      run(3, { forward: 1, sprint }, (s) => {
        expect(Math.abs((s.feet.x - lastX) / DT - speed)).toBeLessThan(0.01);
        expect(Math.abs(s.feet.y - lastY)).toBeLessThan(0.001);
        lastX = s.feet.x;
        lastY = s.feet.y;
      });
    }
  });

  it('climbs the 0.18 m stairs to the landing at full speed', () => {
    const { sim, run } = rig('stairsLowBottom');
    run(4, { forward: 1 });
    expect(sim.feet.y).toBeGreaterThan(1.75);
    expect(sim.feet.z).toBeLessThan(-7.2);
  });

  it('is stopped by the 0.4 m steps and by a 0.45 m ledge', () => {
    const steps = rig('stairsHighBottom');
    steps.run(3, { forward: 1, sprint: true });
    expect(steps.sim.feet.y).toBeLessThan(0.1);
    expect(steps.sim.feet.z).toBeGreaterThan(-4);

    const ledge = rig([4.5, 0, -3.2]);
    ledge.run(2, { forward: 1 });
    expect(ledge.sim.feet.y).toBeLessThan(0.1);
  });

  it('steps up a 0.3 m ledge', () => {
    const { sim, run } = rig([2.5, 0, -3.2]);
    run(1.2, { forward: 1 });
    expect(sim.feet.y).toBeGreaterThan(0.28);
  });

  it('climbs the 35° ramp and is stopped by the 50° ramp', () => {
    const ramp35 = rig('ramp35Bottom');
    ramp35.run(4, { forward: 1 });
    expect(ramp35.sim.feet.y).toBeGreaterThan(1.95);

    const ramp50 = rig('ramp50Bottom');
    ramp50.run(3, { forward: 1, sprint: true });
    expect(ramp50.sim.feet.y).toBeLessThan(0.3);
  });

  it('walks and sprints down slopes without leaving the ground or jittering', () => {
    // Down a ramp from its landing, facing +z: never airborne, no visible bumps (the capsule settles
    // once by under 1 cm where the ramp's foot meets the floor, resting on both), and mid-slope
    // every step drops at the slope rate.
    const descend = (
      start: readonly [number, number, number],
      angleDeg: number,
      sprint: boolean,
    ) => {
      const r = rig(start, 180);
      const tan = Math.tan((angleDeg * Math.PI) / 180);
      let lastY = r.sim.feet.y;
      let airborne = 0;
      let maxRiseM = 0;
      let maxSlopeErrorM = 0;
      r.run(sprint ? 2.5 : 6, { forward: 1, sprint }, (sim) => {
        const dy = sim.feet.y - lastY;
        if (!sim.grounded) airborne++;
        maxRiseM = Math.max(maxRiseM, dy);
        if (sim.feet.y > 0.3 && sim.feet.y < 1.7) {
          const expected = -Math.hypot(sim.velocity.x, sim.velocity.y) * tan * DT;
          maxSlopeErrorM = Math.max(maxSlopeErrorM, Math.abs(dy - expected));
        }
        lastY = sim.feet.y;
      });
      return { finalY: r.sim.feet.y, airborne, maxRiseM, maxSlopeErrorM };
    };

    const walk = descend([-19, 2, -11], 20, false);
    expect(walk.finalY).toBeLessThan(0.05);
    expect(walk.airborne).toBe(0);
    expect(walk.maxRiseM).toBeLessThan(0.01);
    expect(walk.maxSlopeErrorM).toBeLessThan(0.002);

    const sprint = descend([-16, 2, -8.5], 35, true);
    expect(sprint.finalY).toBeLessThan(0.05);
    expect(sprint.airborne).toBe(0);
    expect(sprint.maxSlopeErrorM).toBeLessThan(0.002);
  });

  it('cannot stand up under the tunnel roof, and stands once out', () => {
    const { sim, run } = rig('tunnelEntrance');
    run(4.5, { forward: 1, crouch: true });
    expect(sim.stance).toBe('crouching');
    expect(sim.feet.z).toBeLessThan(-6.5);
    // Asking to stand inside keeps the crouch.
    run(0.5, { crouch: false });
    expect(sim.stance).toBe('crouching');
    // Walking out (still crouched, since the roof is low), it stands by itself.
    run(5, { forward: 1, crouch: false });
    expect(sim.feet.z).toBeLessThan(-10.2);
    expect(sim.stance).toBe('standing');
  });

  it('cannot walk into the tunnel standing up', () => {
    const { sim, run } = rig('tunnelEntrance');
    run(3, { forward: 1 });
    expect(sim.feet.z).toBeGreaterThan(-4.1);
  });

  it('jumps to the GDD apex and lands', () => {
    const { sim, run } = rig('spawn');
    const startY = sim.feet.y;
    let peak = startY;
    let landed = 0;
    run(1.5, { jumpAt: 5 }, (s) => {
      peak = Math.max(peak, s.feet.y);
      if (s.landedSpeedMps > 0) landed = s.landedSpeedMps;
    });
    expect(peak - startY).toBeGreaterThan(0.85);
    expect(peak - startY).toBeLessThan(0.95);
    expect(sim.grounded).toBe(true);
    expect(landed).toBeGreaterThan(3.5);
  });

  it('loses speed into walls but slides along them', () => {
    // At the room's front wall (z −4), walking diagonally into it.
    const { sim, run } = rig([16, 0, -3.2]);
    run(2, { forward: 1, right: 1 });
    expect(sim.feet.z).toBeGreaterThan(-3.75);
    expect(sim.feet.x).toBeGreaterThan(17);
    // The velocity keeps only the part along the wall.
    expect(Math.abs(sim.velocity.y)).toBeLessThan(0.05);
  });

  it('knows the surface underfoot from its contacts', () => {
    for (const surface of ['gravel', 'mud', 'puddle', 'grass', 'tin', 'carpet'] as const) {
      const { sim } = rig(surface);
      expect(sim.surface, surface).toBe(surface);
    }
    const stairs = rig('stairsLowBottom');
    expect(stairs.sim.surface).toBe('dirt');
    stairs.run(2, { forward: 1 });
    expect(stairs.sim.surface).toBe('wood');
  });

  it('sprints until exhausted, then only walks until recovered', () => {
    const { sim, run } = rig('laneStart', -90);
    run(6, { forward: 1, sprint: true });
    expect(sim.sprinting).toBe(true);
    expect(sim.groundSpeedMps).toBeCloseTo(5.2, 1);
    run(1, { forward: 1, sprint: true });
    expect(sim.stamina.exhausted).toBe(true);
    expect(sim.sprinting).toBe(false);
    run(1, { forward: 1, sprint: true });
    expect(sim.groundSpeedMps).toBeCloseTo(1.6, 1);
  });

  it('reports jumps and landings with the surface', () => {
    const { run, events } = rig('gravel');
    const seen: string[] = [];
    events.on('player:jumped', () => seen.push('jumped'));
    let fallSpeedMps = 0;
    events.on('player:landed', (e) => {
      seen.push(`landed ${e.surface}`);
      fallSpeedMps = e.fallSpeedMps;
    });
    run(1.5, { jumpAt: 2 });
    expect(seen).toEqual(['jumped', 'landed gravel']);
    // A jump lands about as fast as it left: √(2 g h) ≈ 4.2 m/s (Rapier counts it grounded a few
    // centimetres early, so a little less).
    expect(fallSpeedMps).toBeGreaterThan(3.9);
    expect(fallSpeedMps).toBeLessThan(4.3);
  });

  it('steps on alternating feet with the surface, never standing still or in the air', () => {
    const { run, events } = rig('gravel', 0);
    const steps: { surface: string; foot: string }[] = [];
    events.on('player:footstep', (e) => steps.push({ surface: e.surface, foot: e.foot }));
    run(1, {});
    expect(steps).toHaveLength(0);
    // Walk across the 3 m gravel patch (z 9.5..12.5) toward −z for one second.
    run(1, { forward: 1 });
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.length).toBeLessThanOrEqual(3);
    expect(steps.every((s) => s.surface === 'gravel')).toBe(true);
    for (let i = 1; i < steps.length; i++) expect(steps[i]?.foot).not.toBe(steps[i - 1]?.foot);
    steps.length = 0;
    run(0.3, { jumpAt: 0 });
    expect(steps).toHaveLength(0);
  });
});
