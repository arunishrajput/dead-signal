import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { Camera } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import { eyeHeightFor } from './movement';
import type { PlayerSim } from './player-sim';

type CameraRigDeps = {
  readonly sim: PlayerSim;
  readonly camera: Camera;
  readonly tuning: PlayerTuning;
};

/**
 * First-person camera (`update` phase). The eye follows the feet interpolated between the last two
 * fixed steps with the scheduler's alpha, so motion stays smooth at any frame rate; the view
 * angles come straight from the intent system. Head-bob, landing dip, crouch smoothing, FOV kick
 * and lean arrive in P2.5.
 */
export function createCameraRigSystem({ sim, camera, tuning }: CameraRigDeps): System {
  const eye = new Vector3();
  return {
    id: 'player.camera',
    phase: 'update',
    enabled: true,
    init: () => {
      // Yaw first, then pitch: the usual first-person order (no roll from looking around).
      camera.rotation.order = 'YXZ';
    },
    update: (ctx) => {
      eye.lerpVectors(sim.prevFeet, sim.feet, ctx.alpha);
      eye.y += eyeHeightFor(sim.stance, tuning.body);
      camera.position.copy(eye);
      camera.rotation.set(sim.pitchRad, sim.yawRad, 0);
    },
  };
}
