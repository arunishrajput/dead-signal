/**
 * The Pishach's procedural animation (P14.4, GDD §8.2): reads a `CreatureBodyPose` each frame and
 * poses the procedural skeleton (`body-geometry.ts`). No clips:
 *
 * - **Crouched lope** (`gait: 'upright'`): hunched far forward, knees splayed, the long arms
 *   hanging to the ground and swinging against the legs; standing, it sinks lower still.
 * - **All fours** (`gait: 'crawl'`, at a run): the torso level, the arms become front legs in a
 *   lateral-sequence crawl, palms flat and fingers splayed, the head craned up to see ahead.
 * - **Screech** (`action: 'scream'`): rears up, arms flung out and back, head thrown up, jaw wide.
 * - **Lunge** (`action: 'reach'`): low and long, both arms reaching for the look target, jaw open.
 * - **Freeze** (frozen wrongness and no speed: the focus beam): rigid mid-step, recoiling from the
 *   light with the head turned away, trembling fast, jaw agape.
 *
 * A stride planner (`body/stride.ts`) plants the feet (and on all fours the hands) where they land
 * and keeps them there; two-bone IK (`body/ik.ts`) bends the limbs to them; the head follows its
 * look target within limits; the wrong-motion layers (`body/wrong-motion.ts`) twitch the upper body
 * and break the cadence. Everything is solved in the model's own axes (the bind pose has identity
 * rotations; forward −Z, right +X), then turned into local rotations down the chain.
 *
 * Allocation-free per frame (module scratch, state made once); `stats()` allocates (debug, tests).
 */
import type { PishachBodyTuning } from '@content/creatures/pishach';
import type { Bone, Object3D } from 'three/webgpu';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { CreatureBodyPose } from '../body/body-pose';
import { solveTwoBone } from '../body/ik';
import type { Stride, StrideInput, StrideLimb } from '../body/stride';
import { createStride, gaitAt, resetStride, stepStride } from '../body/stride';
import type { WrongLayers } from '../body/wrong-motion';
import { cadenceScale, createWrongLayers, stepWrong, twitchAngle } from '../body/wrong-motion';
import type { PishachBind } from './body-geometry';
import { BONE, PISHACH_BONE_PARENTS, PISHACH_BONES } from './body-geometry';

export type PishachBodyStats = {
  readonly crawl: number;
  readonly screech: number;
  readonly lunge: number;
  readonly freeze: number;
  readonly phase: number;
  readonly steps: readonly number[];
  readonly planted: readonly boolean[];
  readonly handsOnGround: boolean;
  readonly jawDeg: number;
  readonly head: { readonly yawDeg: number; readonly pitchDeg: number };
  readonly twitches: number;
};

export type PishachAnimator = {
  update(pose: CreatureBodyPose, dtS: number, nowS: number): void;
  stats(): PishachBodyStats;
};

const DEG = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const DOWN = new Vector3(0, -1, 0);
const LIMB_LEG_L = 0;
const LIMB_LEG_R = 1;
const LIMB_HAND_L = 2;
const LIMB_HAND_R = 3;
/** A frame step never counts for more than this (a hitch, a tab switch). */
const MAX_DT_S = 0.1;

// Scratch (shared by every body: bodies update one at a time).
const _q = new Quaternion();
const _q2 = new Quaternion();
const _qa = new Quaternion();
const _v = new Vector3();
const _target = new Vector3();
const _pole = new Vector3();
const _mid = new Vector3();
const _end = new Vector3();
const _dir = new Vector3();
const _dangle = new Vector3();
const _crawl = new Vector3();
const _screech = new Vector3();
const _lunge = new Vector3();
const _look = new Vector3();
const _axis = new Vector3();
const _gL = { periodS: 1, duty: 0.6, stepHeightM: 0.1 };
const _gC = { periodS: 1, duty: 0.6, stepHeightM: 0.1 };
const _posture = { pelvisM: 0, pelvisBackM: 0, leanDeg: 0, neckLeanDeg: 0 };

type Posture = PishachBodyTuning['postures']['stand'];

function approach(value: number, target: number, maxStep: number): number {
  return value < target ? Math.min(target, value + maxStep) : Math.max(target, value - maxStep);
}

function mixPosture(out: typeof _posture, p: Posture, k: number): void {
  if (k <= 0) return;
  out.pelvisM += (p.pelvisM - out.pelvisM) * k;
  out.pelvisBackM += (p.pelvisBackM - out.pelvisBackM) * k;
  out.leanDeg += (p.leanDeg - out.leanDeg) * k;
  out.neckLeanDeg += (p.neckLeanDeg - out.neckLeanDeg) * k;
}

/** Sets `out` to rotation `angle` about the model's X (positive pitches the front up). */
function pitch(out: Quaternion, angle: number): Quaternion {
  return out.setFromAxisAngle(X, angle);
}

/** A smooth pseudo-random wobble in about [−1, 1] (the tremble), per channel. */
function wobble(tS: number, hz: number, channel: number): number {
  const w = 2 * Math.PI * hz;
  return (
    (Math.sin(tS * w + channel * 1.7) +
      0.6 * Math.sin(tS * w * 1.73 + channel * 2.9) +
      0.3 * Math.sin(tS * w * 2.61 + channel * 0.6)) /
    1.9
  );
}

export function createPishachAnimator(
  group: Object3D,
  bones: readonly Bone[],
  bind: PishachBind,
  t: PishachBodyTuning,
  seed: number,
): PishachAnimator {
  const n = PISHACH_BONES.length;
  if (bones.length !== n) throw new Error(`[pishach body] ${n} bones expected`);
  const S = t.skeleton;
  const restLocal = bind.positions.map((p, i) => {
    const parent = PISHACH_BONE_PARENTS[i] ?? -1;
    const pp = parent >= 0 ? (bind.positions[parent] as readonly number[]) : [0, 0, 0];
    return new Vector3(
      p[0] - (pp[0] as number),
      p[1] - (pp[1] as number),
      p[2] - (pp[2] as number),
    );
  });
  // Model-space transforms of each bone this frame.
  const mq = Array.from({ length: n }, () => new Quaternion());
  const mp = Array.from({ length: n }, () => new Vector3());
  const armLen = S.upperArmM + S.forearmM;
  const twitchBones = t.wrong.twitch.bones.map((name) => {
    const i = PISHACH_BONES.indexOf(name as (typeof PISHACH_BONES)[number]);
    if (i < 0) throw new Error(`[pishach body] no bone ${name} to twitch`);
    return i;
  });

  const stride: Stride = createStride(t.stride.offsets);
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
    active: Uint8Array.from([1, 1, 0, 0]),
    ground: () => rootY,
  };
  const wrong: WrongLayers = createWrongLayers(seed);

  let fresh = true;
  let lastX = 0;
  let lastZ = 0;
  let crawl = 0;
  let screech = 0;
  let lunge = 0;
  let freeze = 0;
  let headYaw = 0;
  let headPitch = 0;
  let jawRad = 0;
  let handsOn = false;
  let cos = 1;
  let sin = 0;
  let px = 0;
  let py = 0;
  let pz = 0;

  /** World → model (the group's frame). */
  const toLocal = (wx: number, wy: number, wz: number, out: Vector3): Vector3 => {
    const dx = wx - px;
    const dz = wz - pz;
    return out.set(cos * dx - sin * dz, wy - py, sin * dx + cos * dz);
  };

  /** Plants a stride limb at its home (a hand coming down, a teleport). */
  const plantAtHome = (i: number): void => {
    const l = stride.limbs[i] as StrideLimb;
    const lateral = input.homes[i * 2] ?? 0;
    const forward = input.homes[i * 2 + 1] ?? 0;
    const x = px + cos * lateral - sin * forward;
    const z = pz - sin * lateral - cos * forward;
    l.planted = true;
    l.plantX = l.x = x;
    l.plantY = l.y = rootY;
    l.plantZ = l.z = z;
    stride.inStance[i] = 1;
  };

  /** A bone's model transform from its parent's and a local rotation; writes the bone. */
  const chain = (i: number, local: Quaternion): void => {
    const parent = PISHACH_BONE_PARENTS[i] as number;
    const pq = mq[parent] as Quaternion;
    (mp[i] as Vector3)
      .copy(restLocal[i] as Vector3)
      .applyQuaternion(pq)
      .add(mp[parent] as Vector3);
    (mq[i] as Quaternion).copy(pq).multiply(local);
    (bones[i] as Bone).quaternion.copy(local);
  };

  /** A bone given its model rotation: its position from the parent's, its local rotation. */
  const orient = (i: number, model: Quaternion): void => {
    const parent = PISHACH_BONE_PARENTS[i] as number;
    const pq = mq[parent] as Quaternion;
    (mp[i] as Vector3)
      .copy(restLocal[i] as Vector3)
      .applyQuaternion(pq)
      .add(mp[parent] as Vector3);
    (mq[i] as Quaternion).copy(model);
    (bones[i] as Bone).quaternion.copy(pq).invert().multiply(model);
  };

  /** Bends a two-bone limb (upper → lower → end) to `target`, the middle joint toward `pole`. */
  const limb = (
    upper: number,
    lower: number,
    lenA: number,
    lenB: number,
    target: Vector3,
    pole: Vector3,
  ): void => {
    // The upper bone's origin (the hip, the shoulder) follows its parent.
    const parent = PISHACH_BONE_PARENTS[upper] as number;
    const root = mp[upper] as Vector3;
    root
      .copy(restLocal[upper] as Vector3)
      .applyQuaternion(mq[parent] as Quaternion)
      .add(mp[parent] as Vector3);
    solveTwoBone(root, target, pole, lenA, lenB, t.stride.maxReachShare, _mid, _end);
    _dir.copy(_mid).sub(root).normalize();
    _q.setFromUnitVectors(DOWN, _dir);
    orient(upper, _q);
    _dir.copy(_end).sub(_mid).normalize();
    _q.setFromUnitVectors(DOWN, _dir);
    orient(lower, _q);
  };

  return {
    update(pose, dtIn, nowS) {
      group.visible = pose.visible;
      if (!pose.visible) {
        fresh = true;
        return;
      }
      const dt = Math.min(MAX_DT_S, Math.max(0, dtIn));
      group.position.set(pose.x, pose.y, pose.z);
      group.rotation.set(0, pose.yawRad, 0);
      px = pose.x;
      py = pose.y;
      pz = pose.z;
      rootY = pose.y;
      cos = Math.cos(pose.yawRad);
      sin = Math.sin(pose.yawRad);
      const speed = pose.speedMps;

      // Blends toward the gait, the action and the freeze.
      const B = t.blendPerS;
      crawl = approach(crawl, pose.gait === 'crawl' ? 1 : 0, B.crawl * dt);
      screech = approach(screech, pose.action === 'scream' ? 1 : 0, B.action * dt);
      lunge = approach(lunge, pose.action === 'reach' ? 1 : 0, B.action * dt);
      const frozen = pose.wrongness >= t.freeze.fromWrongness && speed < t.freeze.belowMps;
      freeze = approach(freeze, frozen ? 1 : 0, B.freeze * dt);

      // The stride: gait rows blended between the lope and the crawl, homes likewise.
      gaitAt(t.gaits.lope, speed, _gL);
      gaitAt(t.gaits.crawl, speed, _gC);
      input.periodS = _gL.periodS + (_gC.periodS - _gL.periodS) * crawl;
      input.duty = _gL.duty + (_gC.duty - _gL.duty) * crawl;
      input.stepHeightM = _gL.stepHeightM + (_gC.stepHeightM - _gL.stepHeightM) * crawl;
      const T = t.stride;
      const legForward = T.legForwardM.lope + (T.legForwardM.crawl - T.legForwardM.lope) * crawl;
      input.homes[0] = -T.legSideM;
      input.homes[1] = legForward;
      input.homes[2] = T.legSideM;
      input.homes[3] = legForward;
      input.homes[4] = -T.handSideM;
      input.homes[5] = T.handForwardM;
      input.homes[6] = T.handSideM;
      input.homes[7] = T.handForwardM;
      input.x = pose.x;
      input.y = pose.y;
      input.z = pose.z;
      input.yawRad = pose.yawRad;
      input.vx = -sin * speed;
      input.vz = -cos * speed;
      input.speedMps = speed;
      input.cadenceScale = cadenceScale(wrong, t.wrong, stride.cycle, pose.wrongness);
      const wantHands = crawl > 0.5;
      if (wantHands && !handsOn) {
        plantAtHome(LIMB_HAND_L);
        plantAtHome(LIMB_HAND_R);
      }
      handsOn = wantHands;
      input.active[LIMB_HAND_L] = handsOn ? 1 : 0;
      input.active[LIMB_HAND_R] = handsOn ? 1 : 0;
      const jumped = Math.hypot(pose.x - lastX, pose.z - lastZ) > t.teleportM;
      lastX = pose.x;
      lastZ = pose.z;
      if (fresh || jumped) {
        resetStride(stride, input);
        fresh = false;
      } else if (freeze < 0.5) {
        // Frozen, it holds rigid where it stands.
        stepStride(stride, T, input, dt);
      }
      stepWrong(wrong, t.wrong, nowS, pose.wrongness);

      // The posture: standing ↔ loping by speed, then all fours, the screech, the lunge, frozen.
      const P = t.postures;
      const moving = Math.min(1, speed / t.lopeFullMps);
      _posture.pelvisM = P.stand.pelvisM;
      _posture.pelvisBackM = P.stand.pelvisBackM;
      _posture.leanDeg = P.stand.leanDeg;
      _posture.neckLeanDeg = P.stand.neckLeanDeg;
      mixPosture(_posture, P.lope, moving);
      mixPosture(_posture, P.crawl, crawl);
      mixPosture(_posture, P.screech, screech);
      mixPosture(_posture, P.lunge, lunge);
      mixPosture(_posture, P.freeze, freeze);
      const phase = stride.phase;
      const bobAmp = (t.bobM.lope + (t.bobM.crawl - t.bobM.lope) * crawl) * moving * (1 - freeze);
      const bob = bobAmp * (0.5 - 0.5 * Math.cos(4 * Math.PI * phase));
      const tremble = freeze * t.freeze.trembleDeg * DEG;
      const hz = t.freeze.trembleHz;

      // Pelvis, spine, chest: the lean shared 40/30/30, the tremble on top.
      const lean = _posture.leanDeg * DEG;
      const sway = 0.03 * moving * (1 - crawl) * Math.sin(2 * Math.PI * phase);
      const pelvis = bones[BONE.pelvis] as Bone;
      (mp[BONE.pelvis] as Vector3).set(sway * 0.4, _posture.pelvisM - bob, _posture.pelvisBackM);
      pitch(mq[BONE.pelvis] as Quaternion, -lean * 0.4);
      _q2.setFromAxisAngle(Z, sway);
      (mq[BONE.pelvis] as Quaternion).multiply(_q2);
      pelvis.position.copy(mp[BONE.pelvis] as Vector3);
      pelvis.quaternion.copy(mq[BONE.pelvis] as Quaternion);
      pitch(_q, -lean * 0.3 + tremble * wobble(nowS, hz, 1));
      _q2.setFromAxisAngle(Y, -sway * 0.8 + tremble * wobble(nowS, hz, 2));
      _q.multiply(_q2);
      chain(BONE.spine, _q);
      pitch(_q, -lean * 0.3 + tremble * wobble(nowS, hz, 3));
      _q2.setFromAxisAngle(Z, tremble * wobble(nowS, hz, 4));
      _q.multiply(_q2);
      chain(BONE.chest, _q);

      // The head: toward its look target within limits; the neck takes a share of the turn.
      const H = t.head;
      let yawTarget = 0;
      let pitchTarget = 0;
      // The neck's base and the head's rough place (before the neck is posed) for the aim.
      _v.copy(restLocal[BONE.neck] as Vector3)
        .applyQuaternion(mq[BONE.chest] as Quaternion)
        .add(mp[BONE.chest] as Vector3);
      if (pose.lookAt) {
        toLocal(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z, _look);
        const dx = _look.x - _v.x;
        const dy = _look.y - (_v.y + S.neckM);
        const dz = _look.z - _v.z;
        yawTarget = Math.atan2(-dx, -dz);
        pitchTarget = Math.atan2(dy, Math.hypot(dx, dz));
      } else {
        // Ahead, a little up (model space): what the lunge reaches for without a target.
        _look.set(0, 0.4, -3);
      }
      yawTarget = Math.max(-H.yawLimitDeg * DEG, Math.min(H.yawLimitDeg * DEG, yawTarget));
      pitchTarget = Math.max(-H.pitchDownDeg * DEG, Math.min(H.pitchUpDeg * DEG, pitchTarget));
      const follow = 1 - Math.exp(-H.followPerS * dt);
      headYaw += (yawTarget - headYaw) * follow;
      headPitch += (pitchTarget - headPitch) * follow;
      // Frozen: it flinches from the light, head turned away and down.
      const yaw = headYaw + freeze * H.flinchYawDeg * DEG + tremble * 2 * wobble(nowS, hz, 5);
      const headUp =
        headPitch +
        screech * H.screechUpDeg * DEG -
        freeze * H.flinchDownDeg * DEG +
        tremble * 2 * wobble(nowS, hz, 6);
      _q.setFromAxisAngle(Y, yaw * H.neckShare);
      _q.multiply(pitch(_q2, -_posture.neckLeanDeg * DEG));
      orient(BONE.neck, _q);
      _q.setFromAxisAngle(Y, yaw);
      _q.multiply(pitch(_q2, headUp));
      orient(BONE.head, _q);
      const J = t.jawDeg;
      const hunting = Math.min(1, Math.max(0, (pose.wrongness - 0.2) / 0.3));
      const jawTarget =
        Math.max(J.snarl * hunting, J.screech * screech, J.lunge * lunge, J.freeze * freeze) * DEG;
      jawRad += (jawTarget - jawRad) * Math.min(1, 14 * dt);
      pitch(_q, -(jawRad + tremble * 1.5 * Math.abs(wobble(nowS, hz * 1.3, 7))));
      chain(BONE.jaw, _q);

      // Legs: to the stride's feet (ankles above the soles), knees forward and splayed.
      for (let side = -1; side <= 1; side += 2) {
        const left = side < 0;
        const foot = stride.limbs[left ? LIMB_LEG_L : LIMB_LEG_R] as StrideLimb;
        toLocal(foot.x, foot.y, foot.z, _target);
        _target.y += S.ankleM;
        _pole.set(side * 0.45, 0.1, -1).normalize();
        const thigh = left ? BONE.thighL : BONE.thighR;
        const shin = left ? BONE.shinL : BONE.shinR;
        limb(thigh, shin, S.thighM, S.shinM, _target, _pole);
        // The foot flat, toes ahead and splayed a little; pointed down while it swings.
        _q.setFromAxisAngle(Y, -side * 10 * DEG);
        if (!foot.planted) _q.multiply(pitch(_q2, -20 * DEG));
        orient(left ? BONE.footL : BONE.footR, _q);
      }

      // Arms: hanging and swinging (the lope) or front legs (all fours), flung out (the
      // screech), reaching (the lunge).
      const A = t.arms;
      for (let side = -1; side <= 1; side += 2) {
        const left = side < 0;
        const upper = left ? BONE.upperArmL : BONE.upperArmR;
        const fore = left ? BONE.forearmL : BONE.forearmR;
        const hand = left ? BONE.handL : BONE.handR;
        const shoulder = _v
          .copy(restLocal[upper] as Vector3)
          .applyQuaternion(mq[BONE.chest] as Quaternion)
          .add(mp[BONE.chest] as Vector3);
        // Counter to the legs: the left arm swings with the right leg.
        const swing = A.dangleSwingM * moving * Math.sin(2 * Math.PI * (phase + (left ? 0.5 : 0)));
        _dangle.set(
          shoulder.x + side * 0.05,
          Math.max(A.dangleWristM, shoulder.y - armLen * 0.97),
          shoulder.z + swing,
        );
        if (handsOn) {
          const l = stride.limbs[left ? LIMB_HAND_L : LIMB_HAND_R] as StrideLimb;
          toLocal(l.x, l.y, l.z, _crawl);
        } else {
          _crawl.set(side * T.handSideM, 0, -T.handForwardM);
        }
        _crawl.y += A.crawlWristM;
        _target.copy(_dangle).lerp(_crawl, crawl);
        _screech.set(
          shoulder.x + side * A.screech[0],
          shoulder.y - A.screech[1],
          shoulder.z + A.screech[2],
        );
        _target.lerp(_screech, screech);
        // Frozen: up across the face against the light, claws splayed.
        _screech.set(
          shoulder.x - side * A.shield[0],
          shoulder.y + A.shield[1],
          shoulder.z + A.shield[2],
        );
        _target.lerp(_screech, freeze);
        _lunge.copy(_look).sub(shoulder);
        if (_lunge.lengthSq() < 1e-6) _lunge.set(0, -0.2, -1);
        _lunge
          .normalize()
          .multiplyScalar(armLen * A.lungeReachShare)
          .add(shoulder);
        _lunge.x += side * A.lungeSplayM;
        _target.lerp(_lunge, lunge);
        if (tremble > 0) {
          _target.x += 0.012 * freeze * wobble(nowS, hz, 8 + side);
          _target.y += 0.012 * freeze * wobble(nowS, hz, 10 + side);
        }
        // Elbows back and out; down and out for the reach; down for the fling.
        _pole.set(side * 0.6, 0, 1);
        _axis.set(side * 0.7, -0.6, 0.4);
        _pole.lerp(_axis, lunge);
        _axis.set(side * 0.3, -1, 0.4);
        _pole.lerp(_axis, screech);
        _axis.set(side * 0.8, -0.6, 0);
        _pole.lerp(_axis, freeze).normalize();
        limb(upper, fore, S.upperArmM, S.forearmM, _target, _pole);
        // The hand: along the forearm, or flat on the ground, fingers ahead (all fours).
        const flat = crawl * (1 - lunge) * (1 - screech);
        const fq = mq[fore] as Quaternion;
        _dir.copy(DOWN).applyQuaternion(fq);
        _axis.set(0, -0.45, -1).normalize();
        _dir.lerp(_axis, flat).normalize();
        _q.setFromUnitVectors(DOWN, _dir);
        _qa.setFromAxisAngle(Y, side * (Math.PI / 2) * flat);
        _q.multiply(_qa);
        orient(hand, _q);
      }

      // A twitch of one upper-body bone (the wrong-motion layer), on top of everything.
      const tw = twitchAngle(wrong, t.wrong, nowS);
      if (tw !== 0) {
        const bone = bones[twitchBones[wrong.twitchBone] ?? BONE.head] as Bone;
        _axis.set(wrong.twitchAxisX, wrong.twitchAxisY, wrong.twitchAxisZ);
        _qa.setFromAxisAngle(_axis, tw);
        bone.quaternion.multiply(_qa);
      }
    },
    stats() {
      return {
        crawl,
        screech,
        lunge,
        freeze,
        phase: stride.phase,
        steps: stride.limbs.map((l) => l.steps),
        planted: stride.limbs.map((l) => l.planted),
        handsOnGround: handsOn,
        jawDeg: jawRad / DEG,
        head: { yawDeg: headYaw / DEG, pitchDeg: headPitch / DEG },
        twitches: wrong.twitches,
      };
    },
  };
}
