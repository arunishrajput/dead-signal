import { Matrix4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createAudioEngine } from './engine';
import type { FakeGain } from './fake-context';
import { createFakeHost, FakeAudioContext } from './fake-context';
import type { OcclusionTest, SpatialTuning, Vec3Like } from './spatial';
import { createSpatialAudio } from './spatial';

const COMP = { thresholdDb: -12, kneeDb: 10, ratio: 2, attackS: 0.01, releaseS: 0.25 };
const TUNING: SpatialTuning = {
  positionSmoothingS: 0.02,
  occlusion: {
    openHz: 20000,
    closedHz: 500,
    closedGain: 0.4,
    raysPerEmitter: 3,
    spreadM: 0.5,
    raysPerFrame: 6,
    smoothingS: 0, // instant, so a reading shows in the same update
  },
};
const DISTANCE = { model: 'inverse', refM: 2, maxM: 60, rolloff: 1 } as const;

function setup(blocked: OcclusionTest | null = null) {
  const ctx = new FakeAudioContext();
  const engine = createAudioEngine<'sfx'>({
    buses: ['sfx'],
    maxVoices: 8,
    fadeS: 0.08,
    stopFadeS: 0.02,
    volumeSmoothingS: 0.02,
    compressor: COMP,
    limiter: COMP,
    createContext: () => ctx.asContext(),
    host: createFakeHost(),
  });
  const spatial = createSpatialAudio(engine, TUNING, blocked);
  return { ctx, engine, spatial };
}

/** A camera at (x, y, z) looking along −Z (three's default). */
const cameraAt = (x: number, y: number, z: number) => ({
  matrixWorld: new Matrix4().makeTranslation(x, y, z),
});

describe('createSpatialAudio', () => {
  it('puts the listener at the camera, facing its −Z with +Y up', () => {
    const { ctx, spatial } = setup();
    spatial.update(1 / 60, {
      matrixWorld: new Matrix4().makeRotationY(Math.PI / 2).setPosition(1, 2, 3),
    });
    const l = ctx.listener;
    expect(l.positionX.value).toBe(1);
    expect(l.positionY.value).toBe(2);
    expect(l.positionZ.value).toBe(3);
    // Turned 90° left: looking along −X.
    expect(l.forwardX.value).toBeCloseTo(-1);
    expect(l.forwardZ.value).toBeCloseTo(0);
    expect(l.upY.value).toBeCloseTo(1);
    expect(spatial.listener).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('builds input → lowpass → gain → HRTF panner → bus with the distance model', () => {
    const { ctx, engine, spatial } = setup();
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      position: { x: 4, y: 0, z: 0 },
    });
    const panner = ctx.panners[0];
    expect(panner).toMatchObject({
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 2,
      maxDistance: 60,
    });
    expect(panner?.positionX.value).toBe(4);
    expect(panner?.connections[0]).toBe(engine.buses.sfx);
    expect(emitter.input).toBeDefined();
  });

  it('sends its panned sound to a send at its gain', () => {
    const { ctx, spatial } = setup();
    const target = ctx.createGain();
    spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      send: { node: target.asNode(), gain: 0.4 },
    });
    const panner = ctx.panners[0];
    const send = panner?.connections[1] as FakeGain | undefined;
    expect(send?.gain.value).toBe(0.4);
    expect(send?.connections[0]).toBe(target);
  });

  it('sends a position only when it moved, eased', () => {
    const { ctx, spatial } = setup();
    const emitter = spatial.createEmitter({ bus: 'sfx', distance: DISTANCE });
    const px = ctx.panners[0]?.positionX;
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(px?.calls.length).toBe(0);
    emitter.setPosition(3, 0, 0);
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(px?.last('setTargetAtTime')).toEqual(['setTargetAtTime', 3, 0, 0.02]);
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(px?.calls.length).toBe(1);
  });

  it('muffles an emitter whose rays are blocked, partly when only some are', () => {
    // A wall across x = 5 from z = −1 to z = 1: only the centre ray to (10, 0, 0) crosses it.
    const wall: OcclusionTest = (from: Vec3Like, to: Vec3Like) => {
      if ((from.x - 5) * (to.x - 5) >= 0) return false;
      const t = (5 - from.x) / (to.x - from.x);
      const z = from.z + (to.z - from.z) * t;
      return Math.abs(z) < 0.2;
    };
    const { ctx, spatial } = setup(wall);
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      position: { x: 10, y: 0, z: 0 },
    });
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(emitter.occlusion).toBeCloseTo(1 / 3);

    const solid: OcclusionTest = () => true;
    const s2 = setup(solid);
    const behind = s2.spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      position: { x: 10, y: 0, z: 0 },
    });
    s2.spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(behind.occlusion).toBe(1);
    expect(behind.cutoffHz).toBeCloseTo(500);
    expect(s2.ctx.filters.at(-1)?.frequency.last('setTargetAtTime')?.[1]).toBeCloseTo(500);
    expect(ctx.filters.at(-1)?.frequency.value).toBeGreaterThan(500);
  });

  it('spends at most its ray budget a frame, round-robin over emitters', () => {
    let rays = 0;
    const counting: OcclusionTest = () => {
      rays += 1;
      return false;
    };
    const { spatial } = setup(counting);
    for (let i = 0; i < 5; i++) {
      spatial.createEmitter({ bus: 'sfx', distance: DISTANCE, position: { x: i, y: 0, z: 1 } });
    }
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(rays).toBe(6); // 2 emitters × 3 rays
    expect(spatial.raysLastUpdate).toBe(6);
  });

  it('casts nothing for emitters beyond their reach or that opt out', () => {
    let rays = 0;
    const counting: OcclusionTest = () => {
      rays += 1;
      return true;
    };
    const { spatial } = setup(counting);
    const far = spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      position: { x: 500, y: 0, z: 0 },
    });
    spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      occlude: false,
      position: { x: 1, y: 0, z: 0 },
    });
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    expect(rays).toBe(0);
    expect(far.occlusion).toBe(0);
  });

  it('ranks its voices by its audibility: distance gain × occlusion gain', () => {
    const { spatial, engine } = setup(() => true);
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: DISTANCE,
      position: { x: 8, y: 0, z: 0 },
    });
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    const voice = emitter.play({} as AudioBuffer, { priority: 1 });
    spatial.update(1 / 60, cameraAt(0, 0, 0));
    // inverse: 2 / (2 + (8 − 2)) = 0.25, × closed gain 0.4.
    expect(emitter.audibility).toBeCloseTo(0.1);
    expect(voice?.audibility).toBeCloseTo(0.1);
    expect(engine.voiceCount).toBe(1);
  });

  it('dispose stops its voices and leaves the system', () => {
    const { spatial, engine } = setup();
    const emitter = spatial.createEmitter({ bus: 'sfx', distance: DISTANCE });
    const voice = emitter.play({} as AudioBuffer, { priority: 1 });
    emitter.dispose();
    expect(voice?.playing).toBe(true); // fading out
    expect(engine.voiceCount).toBe(0);
    expect(spatial.emitterCount).toBe(0);
    expect(emitter.play({} as AudioBuffer, { priority: 1 })).toBeNull();
  });
});
