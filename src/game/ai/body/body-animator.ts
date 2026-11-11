/**
 * The Chudail's procedural animation (P13.5, GDD §8.1): reads a `CreatureBodyPose` each frame and
 * poses the skinned model's bones. No clips: a stride planner plants the feet (and on all fours
 * the hands) with two-bone IK, the hips drop as far as the planted feet need, the spine leans
 * with speed or pitches forward to crawl, limp arms swing against the legs, the head looks at its
 * target within limits (past them when she's wrong), and the wrong-motion layers stutter, twitch
 * and break the cadence. Feet turn 180° at the ankle (her tell).
 *
 * Allocation-free per frame (module scratch, state made once); `stats()` allocates (debug only).
 */
import type { ChudailBodyTuning } from '@content/creatures/chudail-body';
import type { Object3D } from 'three/webgpu';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { CreatureAction, CreatureBodyPose, GroundProbe } from './body-pose';
import type { DriftTracker } from './drift';
import { createDriftTracker, maxDrift, resetDrift, trackDrift } from './drift';
import { solveTwoBone } from './ik';
import type { HeadTurn } from './look';
import { clampLook, followHead, lookAngles } from './look';
import type { Rig } from './rig';
import {
  aimBone,
  createRig,
  rotateWorldAxis,
  setWorldQuat,
  translateWorld,
  worldPos,
  worldQuat,
} from './rig';
import type { Stride, StrideInput } from './stride';
import { createStride, gaitAt, resetStride, stepStride } from './stride';
import type { WrongLayers } from './wrong-motion';
import {
  cadenceScale,
  createWrongLayers,
  stepWrong,
  stuttering,
  twitchAngle,
} from './wrong-motion';

export type BodyStats = {
  readonly plantedDriftM: number;
  readonly crawl: number;
  readonly phase: number;
  readonly steps: readonly number[];
  readonly planted: readonly boolean[];
  /** Per foot: its toes' direction · the travel direction (−1 = pointing straight back). */
  readonly footForward: readonly number[];
  readonly pelvisDropM: number;
  readonly reach: readonly number[];
  /** Per limb: the current plant's drift so far. */
  readonly limbDriftM: readonly number[];
  readonly head: { readonly yawDeg: number; readonly pitchDeg: number };
  readonly stuttering: boolean;
  readonly stutters: number;
  readonly twitches: number;
  readonly backward: boolean;
  readonly frozen: boolean;
};

export type BodyAnimator = {
  /** Debug and screenshots: feet backward (default from the tuning), pose frozen. */
  readonly options: { backward: boolean; frozen: boolean };
  update(pose: CreatureBodyPose, ground: GroundProbe, dtS: number, nowS: number): void;
  stats(): BodyStats;
};

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const LEG_L = 0;
const LEG_R = 1;
const HAND_L = 2;
const HAND_R = 3;
/** Jumps farther than this in a frame are teleports: the feet replant at home. */
const TELEPORT_M = 1.5;
/** The hips never drop farther than this for reach (a bad target must not fold her to the ground). */
const MAX_DROP_M = 0.7;

// Scratch (shared by every body; frames run one body at a time).
const _fwd = new Vector3();
const _right = new Vector3();
const _rightYawed = new Vector3();
const _hip = new Vector3();
const _target = new Vector3();
const _pole = new Vector3();
const _mid = new Vector3();
const _end = new Vector3();
const _child = new Vector3();
const _e1 = new Vector3();
const _w1 = new Vector3();
const _dir = new Vector3();
const _q = new Quaternion();
const _qYaw = new Quaternion();
const _qBack = new Quaternion().setFromAxisAngle(UP, Math.PI);
const _head = new Vector3();
const _toe = new Vector3();
const _look: HeadTurn = { yaw: 0, pitch: 0 };
const _gaitU = { periodS: 1, duty: 0.6, stepHeightM: 0.1 };
const _gaitC = { periodS: 1, duty: 0.6, stepHeightM: 0.1 };

function smooth01(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

type Limb = {
  readonly upper: string;
  readonly lower: string;
  readonly end: string;
  readonly lenA: number;
  readonly lenB: number;
  /** −1 left, +1 right (on the creature's right axis). */
  readonly side: number;
};

export function createBodyAnimator(
  group: Object3D,
  t: ChudailBodyTuning,
  seed: number,
): BodyAnimator {
  const B = t.bones;
  const names = [
    B.pelvis,
    ...B.spine,
    B.neck,
    B.head,
    B.legL.upper,
    B.legL.lower,
    B.legL.end,
    B.legL.toe,
    B.legR.upper,
    B.legR.lower,
    B.legR.end,
    B.legR.toe,
    B.armL.clavicle,
    B.armL.upper,
    B.armL.lower,
    B.armL.end,
    B.armR.clavicle,
    B.armR.upper,
    B.armR.lower,
    B.armR.end,
    ...t.wrong.twitch.bones,
  ];
  const rig: Rig = createRig(group, names);
  group.updateMatrixWorld(true);

  const length = (a: string, b: string): number =>
    worldPos(rig.get(a), _hip).distanceTo(worldPos(rig.get(b), _target));
  const limb = (bones: { upper: string; lower: string; end: string }, side: number): Limb => ({
    upper: bones.upper,
    lower: bones.lower,
    end: bones.end,
    lenA: length(bones.upper, bones.lower),
    lenB: length(bones.lower, bones.end),
    side,
  });
  const limbs: readonly Limb[] = [
    limb(B.legL, -1),
    limb(B.legR, 1),
    limb(B.armL, -1),
    limb(B.armR, 1),
  ];
  // Feet's rest orientation relative to the body (flat, toes ahead).
  const groupRestQ = worldQuat(group, new Quaternion()).invert();
  const footRest = [B.legL.end, B.legR.end].map((n) =>
    groupRestQ.clone().multiply(worldQuat(rig.get(n), new Quaternion())),
  );

  // Trot on all fours (each hand with the opposite foot); upright the hands' steps are unused.
  const stride: Stride = createStride([0, 0.5, 0.5, 0]);
  let probe: GroundProbe = () => null;
  let rootY = 0;
  const input: StrideInput = {
    x: 0,
    y: 0,
    z: 0,
    yawRad: 0,
    vx: 0,
    vz: 0,
    speedMps: 0,
    periodS: 1,
    duty: 0.6,
    stepHeightM: 0.1,
    cadenceScale: 1,
    homes: new Float64Array(8),
    active: Uint8Array.from([1, 1, 1, 1]),
    ground: (x, z) => probe(x, z) ?? rootY,
  };

  const wrong: WrongLayers = createWrongLayers(seed);
  const drift: DriftTracker = createDriftTracker(4);
  const headTurn: HeadTurn = { yaw: 0, pitch: 0 };
  const lookLimits = {
    yawLimitRad: t.head.yawLimitDeg * DEG,
    pitchUpRad: t.head.pitchUpDeg * DEG,
    pitchDownRad: t.head.pitchDownDeg * DEG,
    wrongYawRad: t.head.wrongYawDeg * DEG,
    wrongPitchRad: t.head.wrongPitchDeg * DEG,
  };
  const follow = {
    followPerS: t.head.followPerS,
    snapFrom: t.head.snapFrom,
    snapErrorRad: t.head.snapErrorDeg * DEG,
  };
  const options = { backward: t.backwardFeet, frozen: false };

  let started = false;
  let crawl = 0;
  let drop = 0;
  let lastX = 0;
  let lastZ = 0;
  let nowSeen = 0;
  let action: CreatureAction = 'none';
  let actionW = 0;
  const footDot = [0, 0];
  /** The shoulders' (lateral, forward) from the root as posed, left then right. */
  const shoulders = new Float64Array([-0.17, 0, 0.17, 0]);
  /** Per limb: its target's distance over its reach (> 1: out of reach), for the stats. */
  const reach = new Float64Array(4);

  function setHomes(b: number): void {
    const latLeg = t.legs.homeLateralM + (t.crawl.legLateralM - t.legs.homeLateralM) * b;
    const fwdLeg = t.legs.homeForwardM + (t.crawl.legForwardM - t.legs.homeForwardM) * b;
    const h = input.homes;
    h[0] = -latLeg;
    h[1] = fwdLeg;
    h[2] = latLeg;
    h[3] = fwdLeg;
    // Hands under the shoulders as posed last frame (they move with the crawl's pitch).
    h[4] = (shoulders[0] ?? 0) - t.crawl.handOutM;
    h[5] = (shoulders[1] ?? 0) + t.crawl.handAheadM;
    h[6] = (shoulders[2] ?? 0) + t.crawl.handOutM;
    h[7] = (shoulders[3] ?? 0) + t.crawl.handAheadM;
  }

  /** How far the girdle must drop for a planted limb's target to be reachable. */
  function dropFor(i: number, rootBone: string, lift: number): number {
    const l = stride.limbs[i];
    const lb = limbs[i];
    if (!l?.planted || !lb) return 0;
    worldPos(rig.get(rootBone), _hip);
    const dh = Math.hypot(l.x - _hip.x, l.z - _hip.z);
    const r = (lb.lenA + lb.lenB) * t.legs.reachShare;
    // Out of reach sideways: no drop brings it closer (it would only fold her to the ground).
    if (dh >= r) return 0;
    return _hip.y - (l.y + lift) - Math.sqrt(r * r - dh * dh);
  }

  /** Turns a neck or head part: yaw about up, then pitch about the right axis turned by `cumYaw`. */
  function turnPart(o: Object3D, yawPart: number, cumYaw: number, pitchPart: number): void {
    rotateWorldAxis(o, UP, yawPart);
    _rightYawed.copy(_right).applyAxisAngle(UP, cumYaw);
    rotateWorldAxis(o, _rightYawed, pitchPart);
    o.updateMatrixWorld(true);
  }

  function update(pose: CreatureBodyPose, ground: GroundProbe, dtS: number, nowS: number): void {
    nowSeen = nowS;
    group.visible = pose.visible;
    if (!pose.visible) return;
    const dt = Math.min(0.1, Math.max(0, dtS));
    probe = ground;
    rootY = pose.y;

    // --- Inputs to the planners -------------------------------------------------------------
    const crawlTarget = pose.gait === 'crawl' ? 1 : 0;
    const blendStep = t.gait.blendS > 0 ? dt / t.gait.blendS : 1;
    crawl += Math.max(-blendStep, Math.min(blendStep, crawlTarget - crawl));
    const b = smooth01(crawl);
    const speed = Math.max(0, pose.speedMps);
    gaitAt(t.gait.upright, speed, _gaitU);
    gaitAt(t.gait.crawl, speed, _gaitC);
    const yaw = pose.yawRad;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    _fwd.set(-sy, 0, -cy);
    _right.set(cy, 0, -sy);
    input.x = pose.x;
    input.y = pose.y;
    input.z = pose.z;
    input.yawRad = yaw;
    input.vx = _fwd.x * speed;
    input.vz = _fwd.z * speed;
    input.speedMps = speed;
    input.periodS = _gaitU.periodS + (_gaitC.periodS - _gaitU.periodS) * b;
    input.duty = _gaitU.duty + (_gaitC.duty - _gaitU.duty) * b;
    input.stepHeightM = _gaitU.stepHeightM + (_gaitC.stepHeightM - _gaitU.stepHeightM) * b;
    const wrongness = Math.min(1, Math.max(0, pose.wrongness));
    input.cadenceScale = cadenceScale(wrong, t.wrong, stride.cycle, wrongness);
    setHomes(b);
    const jumped = Math.hypot(pose.x - lastX, pose.z - lastZ) > TELEPORT_M;
    lastX = pose.x;
    lastZ = pose.z;
    if (!started || jumped) {
      resetStride(stride, input);
      resetDrift(drift);
      started = true;
    } else {
      stepStride(stride, t.gait, input, dt);
    }
    stepWrong(wrong, t.wrong, nowS, wrongness);

    // Actions blend in and out (one at a time).
    if (pose.action !== action) {
      actionW = Math.max(0, actionW - dt / t.actions.blendS);
      if (actionW === 0) action = pose.action;
    } else if (action !== 'none') {
      actionW = Math.min(1, actionW + dt / t.actions.blendS);
    }

    // The head's aim (kept turning through stutters and freezes, so it snaps to now).
    worldPos(rig.get(B.head), _head);
    if (pose.lookAt) {
      lookAngles(
        yaw,
        pose.lookAt.x - _head.x,
        pose.lookAt.y - _head.y,
        pose.lookAt.z - _head.z,
        _look,
      );
    } else {
      _look.yaw = 0;
      _look.pitch = 0;
    }
    if (action === 'search') {
      _look.yaw +=
        t.actions.searchYawDeg * DEG * actionW * Math.sin(nowS * t.actions.searchHz * Math.PI * 2);
    }
    clampLook(_look, lookLimits, wrongness);
    followHead(headTurn, _look, follow, wrongness, dt);

    if (options.frozen || stuttering(wrong, nowS)) {
      // Held: nothing moves; a plant during the hold is measured from where it shows after.
      for (let i = 0; i < 4; i++) trackDrift(drift, i, false, 0, 0, 0, nowS);
      return;
    }

    // --- Root and torso ---------------------------------------------------------------------
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.set(0, yaw + t.model.yawOffsetDeg * DEG, 0);
    rig.reset();
    group.updateMatrixWorld(true);

    const pelvis = rig.get(B.pelvis);
    const runShare = Math.min(1, speed / t.hips.runSpeedMps);
    const walkShare = Math.min(1, speed / (t.gait.upright[1]?.speedMps ?? 1));
    const baseDrop =
      t.hips.crouchM + t.hips.runCrouchM * runShare * (1 - b) + t.crawl.pelvisDropM * b;
    const sway = t.hips.swayM * walkShare * (1 - b) * Math.sin(stride.phase * Math.PI * 2);
    translateWorld(pelvis, _right.x * sway, -baseDrop, _right.z * sway);
    const pitch = t.crawl.spinePitchDeg * DEG * b;
    rotateWorldAxis(pelvis, _right, -pitch * 0.4);
    pelvis.updateMatrixWorld(true);
    const lean = t.hips.leanDeg * DEG * runShare * (1 - b);
    const perSpine = (lean + pitch * 0.6) / B.spine.length;
    const peekRoll = action === 'peek' ? t.actions.peekLeanDeg * DEG * actionW : 0;
    for (let k = 0; k < B.spine.length; k++) {
      const bone = rig.get(B.spine[k] as string);
      rotateWorldAxis(bone, _right, -perSpine);
      if (peekRoll !== 0) rotateWorldAxis(bone, _fwd, peekRoll / B.spine.length);
      bone.updateMatrixWorld(true);
    }

    for (let k = 0; k < 2; k++) {
      worldPos(rig.get(k === 0 ? B.armL.upper : B.armR.upper), _hip);
      const dx = _hip.x - pose.x;
      const dz = _hip.z - pose.z;
      shoulders[k * 2] = dx * _right.x + dz * _right.z;
      shoulders[k * 2 + 1] = dx * _fwd.x + dz * _fwd.z;
    }

    // Hips as low as the planted limbs need (at once), rising back slowly.
    let need = Math.max(
      dropFor(LEG_L, B.legL.upper, t.legs.ankleHeightM),
      dropFor(LEG_R, B.legR.upper, t.legs.ankleHeightM),
    );
    if (b > 0.01) {
      need = Math.max(
        need,
        dropFor(HAND_L, B.armL.upper, t.crawl.wristHeightM) * b,
        dropFor(HAND_R, B.armR.upper, t.crawl.wristHeightM) * b,
      );
    }
    drop = Math.min(MAX_DROP_M, Math.max(need, drop - t.hips.riseMps * dt, 0));
    if (drop > 0) {
      translateWorld(pelvis, 0, -drop, 0);
      pelvis.updateMatrixWorld(true);
    }

    // --- Legs: IK to the stride's targets, feet flat (and turned back) ----------------------
    _qYaw.setFromAxisAngle(UP, yaw + t.model.yawOffsetDeg * DEG);
    for (let i = LEG_L; i <= LEG_R; i++) {
      const lb = limbs[i] as Limb;
      const l = stride.limbs[i];
      if (!l) continue;
      const upper = rig.get(lb.upper);
      const lower = rig.get(lb.lower);
      const end = rig.get(lb.end);
      worldPos(upper, _hip);
      _target.set(l.x, l.y + t.legs.ankleHeightM, l.z);
      reach[i] = _target.distanceTo(_hip) / ((lb.lenA + lb.lenB) * t.legs.reachShare);
      _pole.copy(_fwd).addScaledVector(_right, lb.side * 0.12);
      solveTwoBone(_hip, _target, _pole, lb.lenA, lb.lenB, t.legs.reachShare, _mid, _end);
      aimBone(upper, worldPos(lower, _child), _mid);
      aimBone(lower, worldPos(end, _child), _end);
      _q.copy(_qYaw).multiply(footRest[i] as Quaternion);
      if (options.backward) _q.premultiply(_qBack);
      setWorldQuat(end, _q);
      end.updateMatrixWorld(true);
    }

    // --- Arms: limp and swinging upright, IK to the hands' plants on all fours --------------
    const swingAmp = t.arms.swingDeg * DEG * walkShare;
    const screaming = action === 'scream' ? actionW : 0;
    for (let i = HAND_L; i <= HAND_R; i++) {
      const lb = limbs[i] as Limb;
      const l = stride.limbs[i];
      if (!l) continue;
      const upper = rig.get(lb.upper);
      const lower = rig.get(lb.lower);
      const end = rig.get(lb.end);
      worldPos(upper, _hip);
      // Limp: down, a little forward and out; swinging against the same side's leg.
      const legPhase = stride.phase + (i === HAND_L ? 0.5 : 0);
      const swing = swingAmp * Math.sin(legPhase * Math.PI * 2);
      const out = (8 + t.actions.screamArmsOutDeg * screaming) * DEG;
      _dir.set(0, -1, 0);
      rotateVec(_dir, _right, t.arms.forwardDeg * DEG + swing);
      rotateVec(_dir, _fwd, -lb.side * out);
      _e1.copy(_hip).addScaledVector(_dir, lb.lenA);
      rotateVec(_dir, _right, t.arms.elbowBendDeg * DEG);
      _w1.copy(_e1).addScaledVector(_dir, lb.lenB);
      if (i === HAND_R && action === 'reach' && actionW > 0) {
        // Reach: toward the look target, or straight ahead at chest height.
        if (pose.lookAt) _target.set(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
        else _target.copy(_hip).addScaledVector(_fwd, 1);
        _dir.copy(_target).sub(_hip).normalize();
        _target.copy(_hip).addScaledVector(_dir, (lb.lenA + lb.lenB) * t.actions.reachShare);
        _pole.set(0, -1, 0).addScaledVector(_right, 0.5);
        solveTwoBone(_hip, _target, _pole, lb.lenA, lb.lenB, 1, _mid, _end);
        _e1.lerp(_mid, actionW);
        _w1.lerp(_end, actionW);
      }
      if (b > 0.001) {
        _target.set(l.x, l.y + t.crawl.wristHeightM, l.z);
        reach[i] = _target.distanceTo(_hip) / ((lb.lenA + lb.lenB) * t.legs.reachShare);
        _pole
          .copy(_right)
          .multiplyScalar(lb.side * t.crawl.elbowOut)
          .addScaledVector(_fwd, -1)
          .addScaledVector(UP, 0.3);
        solveTwoBone(_hip, _target, _pole, lb.lenA, lb.lenB, t.legs.reachShare, _mid, _end);
        _e1.lerp(_mid, b);
        _w1.lerp(_end, b);
      }
      aimBone(upper, worldPos(lower, _child), _e1);
      aimBone(lower, worldPos(end, _child), _w1);
    }

    // --- Head and neck ----------------------------------------------------------------------
    const neck = rig.get(B.neck);
    const head = rig.get(B.head);
    const share = t.head.neckShare;
    const up = t.head.crawlUpDeg * DEG * b + t.actions.screamHeadUpDeg * DEG * screaming;
    turnPart(neck, headTurn.yaw * share, headTurn.yaw * share, (headTurn.pitch + up) * share);
    turnPart(head, headTurn.yaw * (1 - share), headTurn.yaw, (headTurn.pitch + up) * (1 - share));

    // --- Twitch (upper body only) -----------------------------------------------------------
    const angle = twitchAngle(wrong, t.wrong, nowS);
    if (angle > 1e-4) {
      const name = t.wrong.twitch.bones[wrong.twitchBone];
      if (name !== undefined) {
        const bone = rig.get(name);
        _dir.set(wrong.twitchAxisX, wrong.twitchAxisY, wrong.twitchAxisZ);
        rotateWorldAxis(bone, _dir, angle);
        bone.updateMatrixWorld(true);
      }
    }

    // --- Measure: planted joints' drift, feet's facing --------------------------------------
    for (let i = 0; i < 4; i++) {
      const lb = limbs[i] as Limb;
      const l = stride.limbs[i];
      const counts = i <= LEG_R || b > 0.99;
      worldPos(rig.get(lb.end), _end);
      trackDrift(drift, i, counts && (l?.planted ?? false), _end.x, _end.y, _end.z, nowS);
    }
    for (let i = 0; i < 2; i++) {
      const leg = i === 0 ? B.legL : B.legR;
      worldPos(rig.get(leg.end), _end);
      worldPos(rig.get(leg.toe), _toe);
      const dx = _toe.x - _end.x;
      const dz = _toe.z - _end.z;
      const len = Math.hypot(dx, dz) || 1;
      footDot[i] = (dx * _fwd.x + dz * _fwd.z) / len;
    }
  }

  return {
    options,
    update,
    stats: () => ({
      plantedDriftM: maxDrift(drift, nowSeen, t.stats.driftWindowS),
      crawl,
      phase: stride.phase,
      steps: stride.limbs.map((l) => l.steps),
      planted: stride.limbs.map((l) => l.planted),
      footForward: [...footDot],
      reach: [...reach],
      limbDriftM: [...drift.current],
      pelvisDropM: drop,
      head: { yawDeg: headTurn.yaw / DEG, pitchDeg: headTurn.pitch / DEG },
      stuttering: stuttering(wrong, nowSeen),
      stutters: wrong.stutters,
      twitches: wrong.twitches,
      backward: options.backward,
      frozen: options.frozen,
    }),
  };
}

const _qa = new Quaternion();
function rotateVec(v: Vector3, axis: Vector3, angle: number): void {
  _qa.setFromAxisAngle(axis, angle);
  v.applyQuaternion(_qa);
}
