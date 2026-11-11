/**
 * What the creature runtime writes each frame and the body reads (P13.5): the contract between a
 * creature's simulation (`game/ai/creature-runtime.ts`) and its body (`ChudailBody`). Hot data: a
 * mutable object owned by the creature, written in place, never React state.
 */

export type CreatureGait = 'upright' | 'crawl';
export type CreatureAction = 'none' | 'peek' | 'scream' | 'reach' | 'search';

export type CreatureBodyPose = {
  /** Root on the ground (feet level), world, already interpolated for this frame. */
  x: number;
  y: number;
  z: number;
  /** Facing (travel direction for a walk; the body's own yaw when turning in place). */
  yawRad: number;
  /** Ground speed m/s (drives stride length and cadence). */
  speedMps: number;
  gait: CreatureGait;
  /** Head target (the player's eye), or null to look ahead. */
  lookAt: { x: number; y: number; z: number } | null;
  action: CreatureAction;
  /** 0–1: how strong the wrong-motion layers are (the brain raises it when stalking or chasing). */
  wrongness: number;
  visible: boolean;
};

export function createBodyPose(): CreatureBodyPose {
  return {
    x: 0,
    y: 0,
    z: 0,
    yawRad: 0,
    speedMps: 0,
    gait: 'upright',
    lookAt: null,
    action: 'none',
    wrongness: 0,
    visible: true,
  };
}

/** Ground height under (x, z), or null (the body then keeps the root's y). The runtime passes a navmesh/terrain query. */
export type GroundProbe = (x: number, z: number) => number | null;
