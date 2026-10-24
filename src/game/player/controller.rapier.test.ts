// The real controller system against the real greybox colliders in a headless Rapier world (the
// same 0.19.2 build @react-three/rapier uses). Covers BUILD_PLAN P2.3's greybox acceptance tests.
import { GREYBOX } from '@content/levels/greybox';
import RAPIER from '@dimforge/rapier3d-compat';
import type { SystemContext } from '@engine/core/scheduler';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GameEventBus } from '../events';
import { createGameEvents } from '../events';
import { buildLevelColliders } from '../level/colliders';
import { createSurfaceMap } from '../world/surface-map';
import { createPlayerBody } from './body';
import { createControllerSystem } from './controller.system';
import { createLiveTuning } from './debug';
import type { PlayerSim } from './player-sim';
import { createPlayerSim, placePlayer } from './player-sim';

const DT = 1 / 60;
const CTX: SystemContext = {
  frame: 0,
  elapsedS: 0,
  frameDtS: DT,
  alpha: 0,
  substeps: 1,
  paused: false,
};

type Intent = {
  readonly forward?: number;
  readonly right?: number;
  readonly sprint?: boolean;
  readonly crouch?: boolean;
  readonly jumpAt?: number;
};

type Rig = {
  readonly sim: PlayerSim;
  readonly events: GameEventBus;
  /** Runs `seconds` of fixed steps with a constant intent; calls `each` after every step. */
  run(seconds: number, intent: Intent, each?: (sim: PlayerSim, i: number) => void): void;
};

function rig(at: string | readonly [number, number, number], yawDeg = 0): Rig {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const surfaces = createSurfaceMap();
  buildLevelColliders(world, RAPIER, GREYBOX, surfaces);
  const tuning = createLiveTuning();
  const sim = createPlayerSim(tuning);
  const position = typeof at === 'string' ? GREYBOX.markers[at] : at;
  if (!position) throw new Error(`no marker ${String(at)}`);
  placePlayer(sim, position, yawDeg, 0, tuning.body.skinM);
  const body = createPlayerBody(world, RAPIER, tuning, sim.feet);
  const events = createGameEvents();
  const controller = createControllerSystem({
    sim,
    body,
    tuning,
    rapier: RAPIER,
    surfaces,
    events,
  });
  world.step();
  // Settle onto the ground first.
  for (let i = 0; i < 20; i++) {
    controller.update(CTX, DT);
    world.step();
  }
  return {
    sim,
    events,
    run: (seconds, intent, each) => {
      const steps = Math.round(seconds / DT);
      for (let i = 0; i < steps; i++) {
        sim.move.x = intent.right ?? 0;
        sim.move.y = intent.forward ?? 0;
        sim.sprintRequested = intent.sprint ?? false;
        sim.wantsCrouch = intent.crouch ?? false;
        if (intent.jumpAt === i) sim.jump.bufferS = tuning.jump.bufferS;
        controller.update(CTX, DT);
        world.step();
        each?.(sim, i);
      }
    },
  };
}

beforeAll(async () => {
  await RAPIER.init();
});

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
    // Down a ramp from its landing, facing +z: never airborne, no visible bumps (the controller's
    // skin settles by 2–4 mm where surfaces meet), and mid-slope every step drops at the slope rate.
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
    expect(walk.maxRiseM).toBeLessThan(0.005);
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
});
