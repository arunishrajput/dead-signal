import { AUDIO_TUNING } from '@content/tuning/audio';
import { POST_TUNING } from '@content/tuning/post';
import { createGate } from '@engine/audio/gate';
import { createHeartbeatSource } from '@engine/audio/procedural';
import type { ScreenFx } from '@game/render/screen-fx';
import type { GameAudioEngine } from './game-audio';

/** After the heart calms, its last beat's tail rings out this long before it's detached, s. */
const HEART_RELEASE_S = 1.5;

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Which beats a step of the heart's phase from `prev` to `next` (0–1, wrapping) crossed. */
export function beatsCrossed(
  prev: number,
  next: number,
  dubAt: number,
): { readonly lub: boolean; readonly dub: boolean } {
  const wrapped = next < prev;
  return {
    lub: wrapped,
    dub: wrapped ? prev < dubAt || next >= dubAt : prev < dubAt && next >= dubAt,
  };
}

/** How loud the heart is at `bpm` (GDD §7.8: audible from 100 BPM), 0–1. */
export function heartbeatStrength(bpm: number, t = AUDIO_TUNING.fear.heartbeat): number {
  return smooth(t.fromBpm, t.fullBpm, bpm);
}

export type FearAudio = {
  /** The heartbeat's strength now (0–1). */
  readonly heart: number;
  /** Every frame: beats in step with the screen's pulse. */
  update(): void;
  dispose(): void;
};

/**
 * The body under fear (P9.3): the heartbeat synth thumps on the screen's own beat
 * (`ScreenFx.values.phase`: the lub at 0, the dub at `dubAt`), louder as the BPM climbs. The
 * screen's radio static is the radio's (P9.7, `radio.ts`).
 */
export function createFearAudio(deps: {
  readonly engine: GameAudioEngine;
  readonly fx: ScreenFx;
  readonly seed: number;
}): FearAudio {
  const { engine, fx } = deps;
  const { context } = engine;
  const t = AUDIO_TUNING.fear;
  const { dubAt } = POST_TUNING.fear.pulse;

  const heartbeat = createHeartbeatSource(context, deps.seed);
  const heartGain = context.createGain();
  heartGain.gain.value = t.heartbeat.gain;
  heartbeat.node.connect(heartGain);
  // At rest the heart is detached (not rendered); a beat's tail is under a second.
  const gate = createGate(heartGain, engine.buses.sfx, HEART_RELEASE_S);

  let phase = fx.values.phase;
  let heart = 0;
  return {
    get heart() {
      return heart;
    },
    update: () => {
      const next = fx.values.phase;
      heart = heartbeatStrength(fx.values.bpm, t.heartbeat);
      gate.set(heart > 0.01 ? heart : 0);
      if (heart > 0.01) {
        const crossed = beatsCrossed(phase, next, dubAt);
        if (crossed.lub) heartbeat.beat('lub', heart);
        if (crossed.dub) heartbeat.beat('dub', heart);
      }
      phase = next;
    },
    dispose: () => {
      gate.dispose();
      heartbeat.dispose();
      heartGain.disconnect();
    },
  };
}
