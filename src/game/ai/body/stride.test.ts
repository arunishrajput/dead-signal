import { CHUDAIL_BODY_TUNING } from '@content/creatures/chudail-body';
import { describe, expect, it } from 'vitest';
import type { StrideInput } from './stride';
import { createStride, gaitAt, resetStride, stepStride } from './stride';

const T = CHUDAIL_BODY_TUNING.gait;
const gait = { periodS: 0, duty: 0, stepHeightM: 0 };

function input(speed: number, yaw = 0): StrideInput {
  gaitAt(T.upright, speed, gait);
  return {
    x: 0,
    y: 0,
    z: 0,
    yawRad: yaw,
    vx: -Math.sin(yaw) * speed,
    vz: -Math.cos(yaw) * speed,
    speedMps: speed,
    periodS: gait.periodS,
    duty: gait.duty,
    stepHeightM: gait.stepHeightM,
    cadenceScale: 1,
    homes: Float64Array.from([-0.11, 0, 0.11, 0]),
    active: Uint8Array.from([1, 1]),
    ground: () => 0,
  };
}

/** Walks a biped straight ahead (yaw 0: −Z) for `seconds`, calling `each` after every step. */
function walk(
  speed: number,
  seconds: number,
  dt: number,
  each?: (s: ReturnType<typeof createStride>, t: number) => void,
) {
  const s = createStride([0, 0.5]);
  const inp = input(speed);
  resetStride(s, inp);
  for (let t = 0; t < seconds; t += dt) {
    inp.z -= speed * dt;
    stepStride(s, T, inp, dt);
    each?.(s, t);
  }
  return s;
}

describe('gaitAt', () => {
  it('interpolates the table by speed and clamps at its ends', () => {
    gaitAt(T.upright, 1.3, gait);
    expect(gait.periodS).toBe(1);
    gaitAt(T.upright, (1.3 + 5.8) / 2, gait);
    expect(gait.periodS).toBeCloseTo((1 + 0.62) / 2, 9);
    gaitAt(T.upright, 0, gait);
    expect(gait.periodS).toBe(1.2);
    gaitAt(T.upright, 99, gait);
    expect(gait.periodS).toBe(0.56);
  });
});

describe('stepStride', () => {
  it('never moves a planted foot until its swing starts', () => {
    let checked = 0;
    let dtIndex = 0;
    const s = createStride([0, 0.5]);
    const inp = input(1.3);
    resetStride(s, inp);
    const plant = s.limbs.map((l) => ({ x: l.x, z: l.z, planted: l.planted }));
    for (let t = 0; t < 6; ) {
      // Irregular frames: 8–40 ms.
      const dt = [0.008, 0.016, 0.04, 0.011, 0.033][dtIndex++ % 5] as number;
      t += dt;
      inp.z -= 1.3 * dt;
      inp.yawRad = 0.3 * Math.sin(t); // weaving
      stepStride(s, T, inp, dt);
      s.limbs.forEach((l, i) => {
        const p = plant[i] as { x: number; z: number; planted: boolean };
        if (l.planted && p.planted) {
          expect(l.x).toBe(p.x);
          expect(l.z).toBe(p.z);
          checked++;
        }
        p.planted = l.planted;
        p.x = l.x;
        p.z = l.z;
      });
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('alternates plants left and right', () => {
    const order: number[] = [];
    const steps = [0, 0];
    walk(1.3, 5, 1 / 60, (s) => {
      s.limbs.forEach((l, i) => {
        if (l.steps !== steps[i]) {
          steps[i] = l.steps;
          order.push(i);
        }
      });
    });
    expect(order.length).toBeGreaterThanOrEqual(8);
    for (let k = 1; k < order.length; k++) expect(order[k]).not.toBe(order[k - 1]);
  });

  it('steps faster as the speed rises, as the gait table says', () => {
    const walked = walk(1.3, 10, 1 / 60);
    const ran = walk(5.8, 10, 1 / 60);
    const walkSteps = (walked.limbs[0]?.steps ?? 0) + (walked.limbs[1]?.steps ?? 0);
    const runSteps = (ran.limbs[0]?.steps ?? 0) + (ran.limbs[1]?.steps ?? 0);
    // Two plants per cycle: walk 1.0 s cycles, run 0.62 s.
    expect(walkSteps).toBeGreaterThanOrEqual(19);
    expect(walkSteps).toBeLessThanOrEqual(21);
    expect(runSteps / walkSteps).toBeCloseTo(1 / 0.62, 0);
  });

  it('lands each foot about under its home by mid-stance', () => {
    let worst = 0;
    walk(1.3, 6, 1 / 120, (s, t) => {
      if (t < 1) return;
      s.limbs.forEach((l, i) => {
        if (!l.planted) return;
        // Mid-stance: the foot is level with the hips along the travel (z).
        const p = s.phase + (s.offsets[i] ?? 0);
        const local = p - Math.floor(p);
        if (Math.abs(local - 0.3) < 0.01) {
          const rootZ = -1.3 * t;
          worst = Math.max(worst, Math.abs(l.z - rootZ));
        }
      });
    });
    expect(worst).toBeLessThan(0.08);
  });

  it('stands still with both feet planted, and re-steps after a turn on the spot', () => {
    const s = createStride([0, 0.5]);
    const inp = input(0);
    resetStride(s, inp);
    for (let k = 0; k < 120; k++) stepStride(s, T, inp, 1 / 60);
    expect(s.limbs.every((l) => l.planted && l.steps === 0)).toBe(true);
    inp.yawRad = Math.PI / 2;
    let lifted = false;
    for (let k = 0; k < 240; k++) {
      stepStride(s, T, inp, 1 / 60);
      if (s.limbs.some((l) => !l.planted)) lifted = true;
    }
    expect(lifted).toBe(true);
    // Settled at the new homes: (±0.11 lateral) turned 90° left is ∓0.11 along z.
    expect(s.limbs.every((l) => l.planted)).toBe(true);
    expect(s.limbs[0]?.z).toBeCloseTo(0.11, 2);
    expect(s.limbs[1]?.z).toBeCloseTo(-0.11, 2);
  });

  it('lifts a swinging foot off the ground and puts it down on it', () => {
    let maxY = 0;
    walk(1.3, 3, 1 / 60, (s) => {
      for (const l of s.limbs) {
        if (!l.planted) maxY = Math.max(maxY, l.y);
        else expect(l.y).toBe(0);
      }
    });
    gaitAt(T.upright, 1.3, gait);
    expect(maxY).toBeGreaterThan(gait.stepHeightM * 0.8);
  });
});
