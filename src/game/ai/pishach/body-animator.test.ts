import { PISHACH_BODY_TUNING as T } from '@content/creatures/pishach';
import { Group, Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { CreatureBodyPose } from '../body/body-pose';
import { createBodyPose } from '../body/body-pose';
import { createPishachAnimator } from './body-animator';
import { BONE, createPishachBones, pishachBind } from './body-geometry';

const DT = 1 / 60;

function rig() {
  const bind = pishachBind(T);
  const group = new Group();
  const bones = createPishachBones(bind);
  group.add(bones[0] as never);
  const animator = createPishachAnimator(group, bones, bind, T, 7);
  const pose: CreatureBodyPose = createBodyPose();
  let now = 0;
  const world = (bone: number): Vector3 => {
    group.updateMatrixWorld(true);
    return (bones[bone] as never as Group).getWorldPosition(new Vector3());
  };
  /** Runs `seconds` of frames, the root moving along its facing at `pose.speedMps`. */
  const run = (seconds: number, each?: () => void): void => {
    const frames = Math.round(seconds / DT);
    for (let i = 0; i < frames; i++) {
      pose.x -= Math.sin(pose.yawRad) * pose.speedMps * DT;
      pose.z -= Math.cos(pose.yawRad) * pose.speedMps * DT;
      animator.update(pose, DT, now);
      now += DT;
      each?.();
    }
  };
  return { group, bones, animator, pose, run, world };
}

describe('the Pishach body animator', () => {
  it('crouches low standing, feet on the ground, the long arms hanging near it', () => {
    const r = rig();
    r.run(1);
    const pelvis = r.world(BONE.pelvis);
    expect(pelvis.y).toBeCloseTo(T.postures.stand.pelvisM, 2);
    for (const foot of [BONE.footL, BONE.footR]) {
      expect(r.world(foot).y).toBeCloseTo(T.skeleton.ankleM, 2);
    }
    for (const hand of [BONE.handL, BONE.handR]) {
      expect(r.world(hand).y).toBeLessThan(0.4);
    }
    // Hunched: the head ahead of the pelvis, not above it.
    expect(r.world(BONE.head).z).toBeLessThan(pelvis.z - 0.25);
    expect(r.world(BONE.head).y).toBeLessThan(1.25);
  });

  it('keeps a planted foot where it planted while it lopes', () => {
    const r = rig();
    r.pose.speedMps = 1.8;
    let worst = 0;
    let checked = 0;
    const plant = new Vector3();
    let wasPlanted = false;
    r.run(0.5);
    r.run(3, () => {
      const planted = r.animator.stats().planted[0] === true;
      const at = r.world(BONE.footL);
      if (planted && !wasPlanted) plant.copy(at);
      else if (planted) {
        worst = Math.max(worst, at.distanceTo(plant));
        checked++;
      }
      wasPlanted = planted;
    });
    expect(checked).toBeGreaterThan(30);
    expect(worst).toBeLessThan(0.02);
    expect(r.animator.stats().steps[0]).toBeGreaterThan(3);
  });

  it('runs on all fours: hands planted on the ground ahead, the back level', () => {
    const r = rig();
    r.pose.gait = 'crawl';
    r.pose.speedMps = 5.2;
    r.run(2);
    const s = r.animator.stats();
    expect(s.crawl).toBe(1);
    expect(s.handsOnGround).toBe(true);
    expect(s.steps[2]).toBeGreaterThan(2);
    let lowest = Number.POSITIVE_INFINITY;
    r.run(1, () => {
      lowest = Math.min(lowest, r.world(BONE.handL).y);
    });
    expect(lowest).toBeLessThan(T.arms.crawlWristM + 0.03);
    // Near level: the shoulders a little above the hips (the long arms), not reared up.
    const chest = r.world(BONE.neck);
    const pelvis = r.world(BONE.pelvis);
    expect(Math.abs(chest.y - pelvis.y)).toBeLessThan(0.3);
    expect(chest.z).toBeLessThan(pelvis.z - 0.4);
    expect(r.world(BONE.handL).distanceTo(r.world(BONE.forearmL))).toBeCloseTo(
      T.skeleton.forearmM,
      5,
    );
  });

  it('screeches: rears up, jaw wide, arms flung out', () => {
    const r = rig();
    r.run(0.5);
    const handBefore = r.world(BONE.handL);
    r.pose.action = 'scream';
    r.run(0.6);
    expect(r.animator.stats().jawDeg).toBeGreaterThan(T.jawDeg.screech * 0.8);
    const hand = r.world(BONE.handL);
    expect(hand.x).toBeLessThan(handBefore.x - 0.2);
    expect(hand.y).toBeGreaterThan(handBefore.y + 0.2);
    r.pose.action = 'none';
    r.run(1);
    expect(r.animator.stats().jawDeg).toBeLessThan(5);
  });

  it('lunges: both arms reach for the look target ahead', () => {
    const r = rig();
    r.run(0.5);
    r.pose.lookAt = { x: 0, y: 1.4, z: -1.5 };
    const before = r.world(BONE.handR).z;
    r.pose.action = 'reach';
    r.run(0.5);
    for (const hand of [BONE.handL, BONE.handR]) {
      expect(r.world(hand).z).toBeLessThan(before - 0.4);
      expect(r.world(hand).y).toBeGreaterThan(0.6);
    }
  });

  it('freezes in the beam: holds its feet, trembles, flinches, jaw agape', () => {
    const r = rig();
    r.pose.speedMps = 1.8;
    r.run(1);
    r.pose.speedMps = 0;
    r.pose.wrongness = T.freeze.fromWrongness;
    r.run(0.5);
    const s = r.animator.stats();
    expect(s.freeze).toBe(1);
    expect(s.jawDeg).toBeGreaterThan(T.jawDeg.freeze * 0.7);
    const steps = s.steps.slice();
    const foot = r.world(BONE.footR);
    const q = new Quaternion();
    let moved = 0;
    r.run(1, () => {
      const head = r.bones[BONE.head];
      if (head) {
        moved = Math.max(moved, q.angleTo(head.quaternion));
        q.copy(head.quaternion);
      }
    });
    // Trembling: the head jitters frame to frame…
    expect(moved).toBeGreaterThan(0.2 * (Math.PI / 180));
    // …but the feet hold.
    expect(r.animator.stats().steps).toEqual(steps);
    expect(r.world(BONE.footR).distanceTo(foot)).toBeLessThan(0.03);
  });

  it('holds still when calm and stopped (no tremble)', () => {
    const r = rig();
    r.run(1);
    const q = new Quaternion().copy(r.bones[BONE.head]?.quaternion ?? new Quaternion());
    let moved = 0;
    r.run(0.5, () => {
      const head = r.bones[BONE.head];
      if (head) {
        moved = Math.max(moved, q.angleTo(head.quaternion));
        q.copy(head.quaternion);
      }
    });
    expect(moved).toBeLessThan(0.01);
  });

  it('looks at its target within its limits', () => {
    const r = rig();
    r.pose.lookAt = { x: -3, y: 0.8, z: -1 };
    r.run(1);
    const head = r.animator.stats().head;
    expect(head.yawDeg).toBeGreaterThan(40);
    expect(head.yawDeg).toBeLessThanOrEqual(T.head.yawLimitDeg + 1e-6);
    r.pose.lookAt = { x: 0, y: 0.8, z: 3 };
    r.run(1);
    expect(Math.abs(r.animator.stats().head.yawDeg)).toBeLessThanOrEqual(T.head.yawLimitDeg + 1e-6);
  });

  it('hides when the runtime hides it (far), and replants on return', () => {
    const r = rig();
    r.run(0.2);
    r.pose.visible = false;
    r.run(0.2);
    expect(r.group.visible).toBe(false);
    r.pose.visible = true;
    r.pose.x = 30;
    r.run(0.1);
    expect(r.group.visible).toBe(true);
    expect(Math.abs(r.world(BONE.footL).x - 30)).toBeLessThan(0.5);
  });
});
