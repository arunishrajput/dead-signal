import { AUDIO_TUNING } from '@content/tuning/audio';
import { POST_TUNING } from '@content/tuning/post';
import { createHeartbeatSource, createNoiseSource } from '@engine/audio/procedural';
import type { ScreenFx } from '@game/render/screen-fx';
import type { GameAudioEngine } from './game-audio';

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
  /** The heartbeat's strength and the static's level now (0–1). */
  readonly heart: number;
  readonly static: number;
  /** Every frame: beats in step with the screen's pulse, the static following its level. */
  update(): void;
  dispose(): void;
};

/**
 * The body and the radio under fear (P9.3): the heartbeat synth thumps on the screen's own beat
 * (`ScreenFx.values.phase`: the lub at 0, the dub at `dubAt`), louder as the BPM climbs; radio
 * static (white noise with crackle, band-limited like the radio) follows the screen's static.
 * P9.7's radio chain takes the static over.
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
  heartbeat.node.connect(heartGain).connect(engine.buses.sfx);

  const hiss = createNoiseSource(context, { color: 'white', seed: deps.seed + 1, channels: 1 });
  const crackle = hiss.param('crackle');
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = t.static.lowHz;
  const lowpass = context.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = t.static.highHz;
  const staticGain = context.createGain();
  staticGain.gain.value = 0;
  hiss.node.connect(highpass).connect(lowpass).connect(staticGain).connect(engine.buses.sfx);

  let phase = fx.values.phase;
  let heart = 0;
  let level = -1;
  return {
    get heart() {
      return heart;
    },
    get static() {
      return Math.max(0, level);
    },
    update: () => {
      const next = fx.values.phase;
      heart = heartbeatStrength(fx.values.bpm, t.heartbeat);
      if (heart > 0.01) {
        const crossed = beatsCrossed(phase, next, dubAt);
        if (crossed.lub) heartbeat.beat('lub', heart);
        if (crossed.dub) heartbeat.beat('dub', heart);
      }
      phase = next;
      const s = fx.values.static;
      // Only on change: the static rests at 0 nearly always.
      if (Math.abs(s - level) > 1e-3) {
        level = s;
        const now = context.currentTime;
        staticGain.gain.setTargetAtTime(t.static.gain * s * s, now, t.static.smoothingS);
        crackle.setTargetAtTime(t.static.crackle * s, now, t.static.smoothingS);
      }
    },
    dispose: () => {
      heartbeat.dispose();
      hiss.dispose();
      heartGain.disconnect();
      highpass.disconnect();
      lowpass.disconnect();
      staticGain.disconnect();
    },
  };
}
