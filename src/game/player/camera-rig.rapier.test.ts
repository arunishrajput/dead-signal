// The camera rig on top of the real controller and physics, driven by a real scheduler at
// different frame rates (BUILD_PLAN P2.5: smooth at 30/60/120 FPS, Reduce Motion works).
import { CAMERA_TUNING } from '@content/tuning/camera';
import { beforeAll, describe, expect, it } from 'vitest';
import { createHeadlessRig, initRapier } from './headless-rig';

beforeAll(initRapier);

/** Forward speed of the camera (−z at yaw 0) per frame, after reaching walk speed. */
function forwardSpeeds(hz: number): number[] {
  const rig = createHeadlessRig('spawn', 0);
  rig.frames(hz, 1, { forward: 1 });
  const speeds: number[] = [];
  let lastZ = rig.camera.position.z;
  rig.frames(hz, 1, { forward: 1 }, () => {
    speeds.push((lastZ - rig.camera.position.z) * hz);
    lastZ = rig.camera.position.z;
  });
  return speeds;
}

describe('camera rig', () => {
  for (const hz of [30, 60, 120, 144]) {
    it(`moves the eye at a steady speed at ${hz} FPS (physics at 60 Hz)`, () => {
      const speeds = forwardSpeeds(hz);
      for (const speed of speeds) expect(Math.abs(speed - 1.6)).toBeLessThan(0.05);
    });
  }

  it('bobs about the walk amplitude, and not at all with Reduce Motion', () => {
    const heightRange = (reduceMotion: boolean): number => {
      const rig = createHeadlessRig('spawn', 0);
      rig.settings.getState().update({ accessibility: { reduceMotion } });
      rig.frames(60, 1, { forward: 1 });
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      rig.frames(60, 1, { forward: 1 }, () => {
        min = Math.min(min, rig.camera.position.y);
        max = Math.max(max, rig.camera.position.y);
      });
      return max - min;
    };
    const bob = heightRange(false);
    expect(bob).toBeGreaterThan(CAMERA_TUNING.bob.verticalM.walk * 0.8);
    expect(bob).toBeLessThan(CAMERA_TUNING.bob.verticalM.walk * 1.2);
    expect(heightRange(true)).toBeLessThan(0.001);
  });

  it('dips on landing and springs back', () => {
    const rig = createHeadlessRig('spawn', 0);
    let lowest = 0;
    rig.frames(60, 2, { jumpAt: 3 }, () => {
      lowest = Math.min(lowest, rig.cameraState.dipM);
    });
    expect(lowest).toBeLessThan(-0.05);
    expect(lowest).toBeGreaterThanOrEqual(-CAMERA_TUNING.landing.maxDipM);
    expect(Math.abs(rig.cameraState.dipM)).toBeLessThan(0.002);
  });

  it('lowers the eye smoothly when crouching', () => {
    const rig = createHeadlessRig('spawn', 0);
    rig.frames(60, 0.2, {});
    const heights: number[] = [];
    rig.frames(60, 0.6, { crouch: true }, () => heights.push(rig.cameraState.eyeM));
    expect(heights.at(-1)).toBeCloseTo(1.05, 2);
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i]).toBeLessThanOrEqual(heights[i - 1] ?? 0);
      expect((heights[i - 1] ?? 0) - (heights[i] ?? 0)).toBeLessThan(0.12);
    }
  });

  it('widens the FOV by 4° while sprinting, and back', () => {
    const rig = createHeadlessRig('laneStart', -90);
    rig.frames(60, 2, { forward: 1, sprint: true });
    expect(rig.camera.fov).toBeCloseTo(75 + CAMERA_TUNING.sprintFov.kickDeg, 1);
    rig.frames(60, 2, {});
    expect(rig.camera.fov).toBeCloseTo(75, 1);
  });

  it('leans fully into open space but stops short of a wall', () => {
    // A wall 5 cm beyond the capsule, on the player's right (+x at yaw 0).
    const rig = createHeadlessRig('spawn', 0, (world, rapier) => {
      world.createCollider(rapier.ColliderDesc.cuboid(0.1, 1.5, 1).setTranslation(0.45, 1.5, 6));
    });
    rig.frames(60, 1, { lean: -1 });
    expect(rig.cameraState.lean).toBeLessThan(-0.95);
    rig.frames(60, 1, { lean: 1 });
    expect(rig.cameraState.lean).toBeGreaterThan(0.4);
    expect(rig.cameraState.lean).toBeLessThan(0.8);
    // The camera keeps clear of the wall's face (x 0.35).
    expect(rig.camera.position.x).toBeLessThan(0.35 - 0.1);
  });
});
