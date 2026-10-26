import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import { fillNoise } from '@engine/audio/dsp/noise';
import type { Emitter, OcclusionTest } from '@engine/audio/spatial';
import { createSpatialAudio } from '@engine/audio/spatial';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { queryGroups } from '@engine/physics/groups';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useState } from 'react';
import type { GameAudio } from './game-audio';

/** Occlusion rays hit the world's static geometry (walls, terrain), never bodies or the player. */
const OCCLUDERS = queryGroups(['WORLD_STATIC']);
/** Shorter rays aren't cast (the source is at the listener). */
const MIN_RAY_M = 0.05;
const DEBUG_SPECTRUM_FFT = 4096;

export type AudioSceneProps = {
  readonly audio: GameAudio;
};

/**
 * The game's audio systems that need the scene (P9.2): mount inside `<Physics>`. Spatial audio
 * (`audio.spatial`, `update` phase after the camera rig): the listener follows the player's camera
 * and occlusion rays are cast through Rapier against static geometry.
 * Debug: `__DS__.spatial.{testEmitter([x, y, z] | null), spectrum(fromHz, toHz)}` (a looped pink
 * noise emitter; the sfx bus's mean level in a band, dB), `__DS__.state().spatial`.
 */
export function AudioScene({ audio }: AudioSceneProps): null {
  const scheduler = useScheduler();
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));
  const { world, rapier } = useRapier();

  useEffect(() => {
    const { engine } = audio;
    const { occlusion } = AUDIO_TUNING.spatial;
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const blocked: OcclusionTest = (from, to) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dz = to.z - from.z;
      const length = Math.hypot(dx, dy, dz);
      const reach = length - occlusion.endClearanceM;
      if (length < MIN_RAY_M || reach <= 0) return false;
      ray.origin.x = from.x;
      ray.origin.y = from.y;
      ray.origin.z = from.z;
      ray.dir.x = dx / length;
      ray.dir.y = dy / length;
      ray.dir.z = dz / length;
      return world.castRay(ray, reach, true, undefined, OCCLUDERS) !== null;
    };
    const spatial = createSpatialAudio(engine, AUDIO_TUNING.spatial, blocked);

    // The debug spectrum's tap on the sfx bus, unsmoothed (each read is the latest window), made
    // with the test emitter so its first read already has signal.
    let analyser: AnalyserNode | null = null;
    const tapSfx = (): AnalyserNode => {
      if (!analyser) {
        analyser = engine.context.createAnalyser();
        analyser.fftSize = DEBUG_SPECTRUM_FFT;
        analyser.smoothingTimeConstant = 0;
        engine.buses.sfx.connect(analyser);
      }
      return analyser;
    };
    let test: Emitter<AudioBusId> | null = null;
    const testEmitter = (at: readonly [number, number, number] | null): void => {
      test?.dispose();
      test = null;
      if (!at) return;
      tapSfx();
      const { context } = engine;
      const { gain, seconds } = AUDIO_TUNING.debugEmitter;
      const buffer = context.createBuffer(
        1,
        Math.round(seconds * context.sampleRate),
        context.sampleRate,
      );
      fillNoise(buffer.getChannelData(0), 'pink', 1);
      test = spatial.createEmitter({
        bus: 'sfx',
        distance: AUDIO_TUNING.distance.voice,
        position: { x: at[0], y: at[1], z: at[2] },
      });
      test.play(buffer, { priority: AUDIO_TUNING.priority.sfx, gain, loop: true });
    };
    const spectrum = (fromHz: number, toHz: number): number => {
      const tap = tapSfx();
      const bins = new Float32Array(tap.frequencyBinCount);
      tap.getFloatFrequencyData(bins);
      const hzPerBin = engine.context.sampleRate / tap.fftSize;
      let sum = 0;
      let n = 0;
      for (let i = Math.floor(fromHz / hzPerBin); i <= Math.ceil(toHz / hzPerBin); i++) {
        const db = bins[i];
        if (db === undefined || !Number.isFinite(db)) continue;
        sum += db;
        n += 1;
      }
      return n > 0 ? sum / n : Number.NEGATIVE_INFINITY;
    };

    const removers = [
      scheduler.register({
        id: 'audio.spatial',
        phase: 'update',
        // After the camera rig (0) and the torch (10): the listener hears from this frame's eye.
        order: 50,
        enabled: true,
        update: (_ctx, dt) => {
          camera.updateMatrixWorld();
          spatial.update(dt, camera);
        },
      }),
      exposeDebug('spatial', { testEmitter, spectrum }),
      exposeDebugState('spatial', () => ({
        emitters: spatial.emitterCount,
        rays: spatial.raysLastUpdate,
        listener: [spatial.listener.x, spatial.listener.y, spatial.listener.z],
        test: test && {
          occlusion: test.occlusion,
          cutoffHz: test.cutoffHz,
          audibility: test.audibility,
          distanceM: test.distanceM,
        },
      })),
    ];
    return () => {
      for (const remove of removers) remove();
      analyser?.disconnect();
      spatial.dispose();
    };
  }, [audio, scheduler, camera, world, rapier]);

  return null;
}
